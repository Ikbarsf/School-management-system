import "server-only";

import { redirect } from "next/navigation";
import { hasPublicSupabaseEnv } from "@/lib/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { AppRole, ProfileRecord } from "@/types/database";
import { hasRequiredRole } from "./guards";

export type SessionResolution =
  | { status: "unconfigured"; profile: null }
  | { status: "unauthenticated"; profile: null }
  | { status: "inactive"; profile: null }
  | { status: "no_profile"; profile: null }
  | { status: "authenticated"; profile: ProfileRecord };

export async function resolveCurrentSession(): Promise<SessionResolution> {
  if (!hasPublicSupabaseEnv()) {
    return { status: "unconfigured", profile: null };
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { status: "unauthenticated", profile: null };
  }

  // Ambil profil dari tabel public.profiles menggunakan server client terikat RLS (bukan user_metadata!)
  const { data: rlsProfile, error: rlsError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (!rlsError && rlsProfile) {
    if (!rlsProfile.is_active) {
      return { status: "inactive", profile: null };
    }
    return { status: "authenticated", profile: rlsProfile };
  }

  // Jika RLS mengembalikan kosong, cek apakah akun ada namun nonaktif
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const admin = createAdminSupabaseClient();
    const { data: rawProfile } = await admin
      .from("profiles")
      .select("id, is_active")
      .eq("id", user.id)
      .maybeSingle();

    if (rawProfile && !rawProfile.is_active) {
      return { status: "inactive", profile: null };
    }
  }

  return { status: "no_profile", profile: null };
}

export async function requireActiveProfile(): Promise<ProfileRecord> {
  const resolution = await resolveCurrentSession();

  if (resolution.status === "unconfigured") {
    redirect("/login?reason=unconfigured");
  }

  if (resolution.status === "unauthenticated") {
    redirect("/login");
  }

  if (resolution.status === "inactive") {
    redirect("/api/auth/logout?reason=inactive");
  }

  if (resolution.status === "no_profile") {
    redirect("/api/auth/logout?reason=no_profile");
  }

  return resolution.profile;
}

export async function requireRole(
  allowedRoles: readonly AppRole[]
): Promise<ProfileRecord> {
  const profile = await requireActiveProfile();

  if (!hasRequiredRole(profile, allowedRoles)) {
    redirect("/akses-ditolak");
  }

  return profile;
}
