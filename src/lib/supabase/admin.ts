import "server-only";

import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getPublicSupabaseEnv } from "@/lib/env";
import type { Database } from "@/types/database";

const serviceRoleSchema = z
  .string()
  .min(1, "SUPABASE_SERVICE_ROLE_KEY wajib diisi di environment server.");

export function getServiceRoleKey(): string {
  const parsed = serviceRoleSchema.safeParse(
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );
  if (!parsed.success) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi pada environment server."
    );
  }
  return parsed.data;
}

export function createAdminSupabaseClient() {
  const { NEXT_PUBLIC_SUPABASE_URL } = getPublicSupabaseEnv();
  const serviceRoleKey = getServiceRoleKey();

  return createClient<Database>(NEXT_PUBLIC_SUPABASE_URL, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
