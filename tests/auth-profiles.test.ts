import { afterAll, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { hasRequiredRole, isProfileActive } from "@/lib/auth/guards";
import { getNavigationForRole, isNavItemActive } from "@/lib/auth/navigation";
import {
  createUserSchema,
  loginSchema,
  sanitizeInternalNextPath,
  updateUserSchema,
} from "@/lib/auth/schemas";
import type { Database } from "@/types/database";

describe("Auth schemas & redirect sanitization", () => {
  it("menerima kredensial login yang valid dan menolak email/password tidak valid", () => {
    expect(
      loginSchema.safeParse({
        email: "guru@sekolah.sch.id",
        password: "Password123!",
      }).success
    ).toBe(true);

    expect(
      loginSchema.safeParse({
        email: "bukan-email",
        password: "Password123!",
      }).success
    ).toBe(false);

    expect(
      loginSchema.safeParse({
        email: "guru@sekolah.sch.id",
        password: "123",
      }).success
    ).toBe(false);
  });

  it("memvalidasi pembuatan dan pembaruan pengguna dengan role resmi", () => {
    expect(
      createUserSchema.safeParse({
        fullName: "Siti Aminah",
        email: "siti@sekolah.sch.id",
        password: "Password123!",
        role: "staff_tu",
        isActive: true,
      }).success
    ).toBe(true);

    expect(
      createUserSchema.safeParse({
        fullName: "Anon",
        email: "anon@sekolah.sch.id",
        password: "Password123!",
        role: "superadmin",
      }).success
    ).toBe(false);

    expect(
      updateUserSchema.safeParse({
        userId: "not-a-uuid",
        fullName: "Nama",
        role: "guru",
        isActive: true,
      }).success
    ).toBe(false);
  });

  it("mencegah open redirect pada parameter next", () => {
    expect(sanitizeInternalNextPath("/dokumen")).toBe("/dokumen");
    expect(sanitizeInternalNextPath("https://evil.example")).toBe("/dashboard");
    expect(sanitizeInternalNextPath("//evil.example")).toBe("/dashboard");
    expect(sanitizeInternalNextPath(undefined)).toBe("/dashboard");
  });
});

describe("Role & active status authorization guards", () => {
  it("menolak pengguna nonaktif meskipun memiliki role yang diizinkan", () => {
    expect(isProfileActive({ is_active: false })).toBe(false);
    expect(isProfileActive(null)).toBe(false);
    expect(
      hasRequiredRole({ role: "admin", is_active: false }, ["admin"])
    ).toBe(false);
  });

  it("mengizinkan hanya role yang sesuai dan berstatus aktif", () => {
    expect(hasRequiredRole({ role: "admin", is_active: true }, ["admin"])).toBe(
      true
    );
    expect(hasRequiredRole({ role: "guru", is_active: true }, ["admin"])).toBe(
      false
    );
    expect(
      hasRequiredRole({ role: "staff_tu", is_active: true }, [
        "admin",
        "staff_tu",
      ])
    ).toBe(true);
    expect(
      hasRequiredRole({ role: "kepala_sekolah", is_active: true }, [
        "admin",
        "kepala_sekolah",
      ])
    ).toBe(true);
  });
});

describe("Navigasi per role", () => {
  it("hanya menampilkan manajemen pengguna untuk admin", () => {
    const flattenHrefs = (role: Parameters<typeof getNavigationForRole>[0]) =>
      getNavigationForRole(role).flatMap((g) => g.items.map((i) => i.href));

    expect(flattenHrefs("admin")).toContain("/admin/users");
    expect(flattenHrefs("guru")).not.toContain("/admin/users");
    expect(flattenHrefs("guru")).not.toContain("/surat");
    expect(flattenHrefs("staff_tu")).not.toContain("/admin/users");
    expect(flattenHrefs("staff_tu")).toContain("/surat");
    expect(flattenHrefs("kepala_sekolah")).not.toContain("/admin/users");
    expect(flattenHrefs("kepala_sekolah")).toContain("/pengaturan/laporan");
  });

  it("menandai menu sidebar Guru secara tepat termasuk item dengan query ?tab=cari", () => {
    const guruHrefs = getNavigationForRole("guru").flatMap((g) =>
      g.items.map((i) => i.href)
    );

    // Saat di /dashboard: hanya Dashboard aktif
    expect(
      isNavItemActive(
        "/dashboard",
        "/dashboard",
        new URLSearchParams(),
        guruHrefs
      )
    ).toBe(true);
    expect(
      isNavItemActive(
        "/dokumen",
        "/dashboard",
        new URLSearchParams(),
        guruHrefs
      )
    ).toBe(false);
    expect(
      isNavItemActive(
        "/dokumen?tab=cari",
        "/dashboard",
        new URLSearchParams(),
        guruHrefs
      )
    ).toBe(false);

    // Saat di /dokumen: hanya Dokumen Sekolah aktif
    expect(
      isNavItemActive("/dokumen", "/dokumen", new URLSearchParams(), guruHrefs)
    ).toBe(true);
    expect(
      isNavItemActive(
        "/dokumen?tab=cari",
        "/dokumen",
        new URLSearchParams(),
        guruHrefs
      )
    ).toBe(false);

    // Saat di /dokumen?tab=cari: hanya Pencarian Dokumen aktif
    const cariParams = new URLSearchParams("tab=cari");
    expect(isNavItemActive("/dokumen", "/dokumen", cariParams, guruHrefs)).toBe(
      false
    );
    expect(
      isNavItemActive("/dokumen?tab=cari", "/dokumen", cariParams, guruHrefs)
    ).toBe(true);
  });
});

// Integration test RLS Supabase (berjalan bila env Supabase terisi)
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const hasLiveSupabase = Boolean(
  supabaseUrl && supabaseAnonKey && supabaseServiceRoleKey
);

describe.skipIf(!hasLiveSupabase)("Supabase RLS profiles (live)", () => {
  const createdUserIds: string[] = [];

  const adminClient = hasLiveSupabase
    ? createClient<Database>(supabaseUrl!, supabaseServiceRoleKey!, {
        auth: { autoRefreshToken: false, persistSession: false },
      })
    : null;

  afterAll(async () => {
    if (!adminClient) return;
    for (const id of createdUserIds) {
      await adminClient.auth.admin.deleteUser(id);
    }
  }, 20_000);

  it("menegakkan RLS profil sendiri, isolasi antar user, blokir eskalasi role, dan blokir user nonaktif", async () => {
    if (!adminClient) return;

    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const password = "TestPassword123!";
    const guruEmail = `test-guru-${suffix}@example.com`;
    const tuEmail = `test-tu-${suffix}@example.com`;

    const { data: guruAuth, error: guruErr } =
      await adminClient.auth.admin.createUser({
        email: guruEmail,
        password,
        email_confirm: true,
      });
    expect(guruErr).toBeNull();
    createdUserIds.push(guruAuth.user!.id);

    const { data: tuAuth, error: tuErr } =
      await adminClient.auth.admin.createUser({
        email: tuEmail,
        password,
        email_confirm: true,
      });
    expect(tuErr).toBeNull();
    createdUserIds.push(tuAuth.user!.id);

    const { error: insertProfilesErr } = await adminClient
      .from("profiles")
      .insert([
        {
          id: guruAuth.user!.id,
          full_name: "Guru Uji",
          email: guruEmail,
          role: "guru",
          is_active: true,
        },
        {
          id: tuAuth.user!.id,
          full_name: "TU Uji",
          email: tuEmail,
          role: "staff_tu",
          is_active: true,
        },
      ]);
    expect(insertProfilesErr).toBeNull();

    const guruClient = createClient<Database>(supabaseUrl!, supabaseAnonKey!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { error: signInErr } = await guruClient.auth.signInWithPassword({
      email: guruEmail,
      password,
    });
    expect(signInErr).toBeNull();

    // 1. User aktif dapat membaca profilnya sendiri
    const { data: ownProfile } = await guruClient
      .from("profiles")
      .select("*")
      .eq("id", guruAuth.user!.id)
      .maybeSingle();
    expect(ownProfile?.role).toBe("guru");

    // 2. User biasa tidak dapat membaca profil user lain
    const { data: otherProfile } = await guruClient
      .from("profiles")
      .select("*")
      .eq("id", tuAuth.user!.id)
      .maybeSingle();
    expect(otherProfile).toBeNull();

    // 3. User biasa ditolak saat mencoba mengubah role miliknya sendiri
    const { error: escalateErr } = await guruClient
      .from("profiles")
      .update({ role: "admin" })
      .eq("id", guruAuth.user!.id);
    expect(escalateErr).not.toBeNull();

    // 4. User yang dinonaktifkan tidak dapat membaca profilnya sendiri
    await adminClient
      .from("profiles")
      .update({ is_active: false })
      .eq("id", guruAuth.user!.id);

    const { data: inactiveRead } = await guruClient
      .from("profiles")
      .select("*")
      .eq("id", guruAuth.user!.id)
      .maybeSingle();
    expect(inactiveRead).toBeNull();
  }, 20_000);
});
