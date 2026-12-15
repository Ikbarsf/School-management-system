import type { Metadata } from "next";
import { ErrorState } from "@/components/feedback/error-state";
import { Badge } from "@/components/ui/badge";
import { requireRole } from "@/lib/auth/session";
import { getAllCategories } from "@/lib/folders/queries";
import { CategoryManagement } from "./category-management";

export const metadata: Metadata = {
  title: "Kategori Dokumen",
};

export default async function AdminCategoriesPage() {
  await requireRole(["admin"]);
  const { categories, error } = await getAllCategories();

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Kategori Dokumen
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Kelola daftar kategori untuk mengklasifikasikan Folder Sekolah.
          </p>
        </div>
        <Badge variant="info">Khusus Admin</Badge>
      </div>

      {error ? (
        <ErrorState
          title="Gagal memuat kategori"
          description="Pastikan migrasi database Fase 2 sudah diterapkan di Supabase."
        />
      ) : (
        <CategoryManagement categories={categories} />
      )}
    </div>
  );
}
