import type { Metadata } from "next";
import { ErrorState } from "@/components/feedback/error-state";
import { Badge } from "@/components/ui/badge";
import { requireActiveProfile } from "@/lib/auth/session";
import { getFolderWorkspaceData } from "@/lib/folders/queries";
import { ROLE_LABELS } from "@/types/database";
import { FolderWorkspace } from "./folder-workspace";

export const metadata: Metadata = {
  title: "Folder & Dokumen Sekolah",
};

export default async function DokumenPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const profile = await requireActiveProfile();
  const { tab } = await searchParams;
  const { data, error } = await getFolderWorkspaceData(profile);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Folder &amp; Dokumen Sekolah
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Struktur Folder Sekolah yang dapat diakses oleh peran{" "}
            <span className="font-medium text-slate-700">
              {ROLE_LABELS[profile.role]}
            </span>
            .
          </p>
        </div>
        <Badge variant="info" className="self-start sm:self-auto">
          Fase 2 Aktif • Folder &amp; Permission
        </Badge>
      </div>

      {error || !data ? (
        <ErrorState
          title="Gagal memuat Folder Sekolah"
          description={
            error ??
            "Terjadi kesalahan saat membaca struktur folder dari database."
          }
        />
      ) : (
        <FolderWorkspace
          profile={profile}
          folders={data.folders}
          categories={data.categories}
          effectivePermissionsByFolder={data.effectivePermissionsByFolder}
          explicitGrantsByFolder={data.explicitGrantsByFolder}
          assignableUsers={data.assignableUsers}
          initialTab={tab}
        />
      )}
    </div>
  );
}
