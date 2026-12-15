import type { Metadata } from "next";
import { ErrorState } from "@/components/feedback/error-state";
import { Badge } from "@/components/ui/badge";
import { requireRole } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { UserManagement } from "./user-management";

export const metadata: Metadata = {
  title: "Manajemen Pengguna",
};

export default async function AdminUsersPage() {
  const currentAdmin = await requireRole(["admin"]);
  const supabase = await createServerSupabaseClient();

  const { data: users, error } = await supabase
    .from("profiles")
    .select("*")
    .order("created_at", { ascending: false });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Manajemen Pengguna &amp; Role
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Buat akun baru, atur peran sekolah, atau aktifkan/nonaktifkan akses
            pengguna.
          </p>
        </div>
        <Badge variant="info">Khusus Admin</Badge>
      </div>

      {error ? (
        <ErrorState
          title="Gagal memuat daftar pengguna"
          description="Periksa koneksi Supabase dan pastikan migrasi database Fase 1 sudah diterapkan."
        />
      ) : (
        <UserManagement users={users ?? []} currentAdminId={currentAdmin.id} />
      )}
    </div>
  );
}
