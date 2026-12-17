import type { Metadata } from "next";
import { ErrorState } from "@/components/feedback/error-state";
import { Badge } from "@/components/ui/badge";
import { requireActiveProfile } from "@/lib/auth/session";
import { getMaxDocumentSizeBytes } from "@/lib/documents/config";
import { queryDocuments } from "@/lib/documents/queries";
import { getFolderWorkspaceData } from "@/lib/folders/queries";
import { getDriveIntegrationSummary } from "@/lib/google-drive/service";
import { ROLE_LABELS } from "@/types/database";
import { FolderWorkspace } from "./folder-workspace";

export const metadata: Metadata = {
  title: "Folder & Dokumen Sekolah",
};

interface DokumenSearchParams {
  tab?: string;
  folderId?: string;
  q?: string;
  searchFolder?: string;
  cat?: string;
  from?: string;
  to?: string;
  docStatus?: string;
  page?: string;
}

export default async function DokumenPage({
  searchParams,
}: {
  searchParams: Promise<DokumenSearchParams>;
}) {
  const profile = await requireActiveProfile();
  const params = await searchParams;
  const activeTab = params.tab === "cari" ? "cari" : "folder";
  const selectedFolderId =
    params.folderId && params.folderId.trim().length > 0
      ? params.folderId.trim()
      : null;

  const parsedPage = Number(params.page ?? "1");
  const currentPage =
    Number.isFinite(parsedPage) && parsedPage >= 1 ? Math.floor(parsedPage) : 1;

  const docStatus: "active" | "archived" | "upload_failed" =
    params.docStatus === "archived"
      ? "archived"
      : params.docStatus === "upload_failed" && profile.role === "admin"
        ? "upload_failed"
        : "active";

  const [{ data, error }, driveSummaryRes, documentsRes] = await Promise.all([
    getFolderWorkspaceData(profile),
    getDriveIntegrationSummary(),
    activeTab === "cari"
      ? queryDocuments({
          search: params.q,
          folderId: params.searchFolder,
          categoryId: params.cat,
          dateFrom: params.from,
          dateTo: params.to,
          status: "active",
          page: currentPage,
          pageSize: 12,
        })
      : selectedFolderId
        ? queryDocuments({
            folderId: selectedFolderId,
            status: docStatus,
            page: currentPage,
            pageSize: 12,
          })
        : Promise.resolve({
            documents: [],
            totalCount: 0,
            page: 1,
            pageSize: 12,
            totalPages: 1,
            error: null,
          }),
  ]);

  const driveConnected = driveSummaryRes.summary.status === "connected";
  const maxSizeBytes = getMaxDocumentSizeBytes();

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Folder &amp; Dokumen Sekolah
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Struktur Folder Sekolah dan dokumen yang dapat diakses oleh peran{" "}
            <span className="font-medium text-slate-700">
              {ROLE_LABELS[profile.role]}
            </span>
            .
          </p>
        </div>
        <Badge variant="info" className="self-start sm:self-auto">
          Fase 4 Aktif • Folder &amp; Dokumen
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
          initialTab={activeTab}
          initialSelectedFolderId={selectedFolderId}
          docStatusFilter={docStatus}
          documentsResult={documentsRes}
          driveConnected={driveConnected}
          maxSizeBytes={maxSizeBytes}
          searchFilters={{
            q: params.q ?? "",
            folder: params.searchFolder ?? "",
            cat: params.cat ?? "",
            from: params.from ?? "",
            to: params.to ?? "",
          }}
        />
      )}
    </div>
  );
}
