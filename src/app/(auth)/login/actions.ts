"use server";

import { redirect } from "next/navigation";
import { hasPublicSupabaseEnv } from "@/lib/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { loginSchema, sanitizeInternalNextPath } from "@/lib/auth/schemas";

export interface LoginActionState {
  error: string | null;
}

export async function loginAction(
  _prevState: LoginActionState,
  formData: FormData
): Promise<LoginActionState> {
  if (!hasPublicSupabaseEnv()) {
    return {
      error:
        "Konfigurasi Supabase belum diisi pada environment server (.env.local).",
    };
  }

  const rawEmail = formData.get("email");
  const rawPassword = formData.get("password");
  const rawNext = formData.get("next");

  const parsed = loginSchema.safeParse({
    email: typeof rawEmail === "string" ? rawEmail : "",
    password: typeof rawPassword === "string" ? rawPassword : "",
  });

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        "Periksa kembali email dan kata sandi Anda.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error || !data.user) {
    return {
      error: "Email atau kata sandi salah.",
    };
  }

  // Periksa profil dan status aktif di database server
  const { data: profile } = await supabase
    .from("profiles")
    .select("id, is_active")
    .eq("id", data.user.id)
    .maybeSingle();

  if (!profile) {
    // Cek via service_role apakah akun memang ada tetapi nonaktif
    if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const admin = createAdminSupabaseClient();
      const { data: rawProfile } = await admin
        .from("profiles")
        .select("is_active")
        .eq("id", data.user.id)
        .maybeSingle();

      await supabase.auth.signOut();

      if (rawProfile && !rawProfile.is_active) {
        return {
          error:
            "Akun Anda saat ini dinonaktifkan. Hubungi Admin sekolah untuk mengaktifkan kembali.",
        };
      }
    } else {
      await supabase.auth.signOut();
    }

    return {
      error:
        "Profil akun tidak ditemukan atau tidak aktif. Hubungi Admin sekolah.",
    };
  }

  if (!profile.is_active) {
    await supabase.auth.signOut();
    return {
      error:
        "Akun Anda saat ini dinonaktifkan. Hubungi Admin sekolah untuk mengaktifkan kembali.",
    };
  }

  const target = sanitizeInternalNextPath(
    typeof rawNext === "string" ? rawNext : null
  );
  redirect(target);
}
