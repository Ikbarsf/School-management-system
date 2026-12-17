import {
  AlertTriangle,
  Archive,
  BarChart3,
  FileText,
  FolderTree,
  HardDrive,
} from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { AUDIT_ACTION_LABELS } from "@/lib/audit/service";
import type { SummaryReportData } from "@/lib/documents/queries";
import { formatTanggalWaktuIndonesia, formatUkuranFile } from "@/lib/utils";
import { ROLE_LABELS } from "@/types/database";

interface SummaryReportViewProps {
  data: SummaryReportData;
  isAdmin: boolean;
}

export function SummaryReportView({ data, isAdmin }: SummaryReportViewProps) {
  if (data.error) {
    return (
      <ErrorState
        title="Gagal memuat Laporan Ringkasan"
        description={data.error}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Folder Aktif Dapat Diakses
                </p>
                <p className="mt-2 text-2xl font-semibold text-slate-900">
                  {data.activeFoldersCount}
                </p>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                <FolderTree className="h-4 w-4" aria-hidden="true" />
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {data.archivedFoldersCount} folder diarsipkan.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Dokumen Aktif
                </p>
                <p className="mt-2 text-2xl font-semibold text-slate-900">
                  {data.activeDocumentsCount}
                </p>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <FileText className="h-4 w-4" aria-hidden="true" />
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Total kapasitas terdata: {formatUkuranFile(data.totalSizeBytes)}.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Dokumen Diarsipkan
                </p>
                <p className="mt-2 text-2xl font-semibold text-slate-900">
                  {data.archivedDocumentsCount}
                </p>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                <Archive className="h-4 w-4" aria-hidden="true" />
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Tetap tersimpan aman di Google Drive.
            </p>
          </CardContent>
        </Card>

        {isAdmin ? (
          <Card>
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Rekonsiliasi Gagal Unggah
                  </p>
                  <p className="mt-2 text-2xl font-semibold text-slate-900">
                    {data.failedDocumentsCount}
                  </p>
                </div>
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-50 text-red-600">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                </div>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Catatan upload_failed yang perlu ditindaklanjuti Admin.
              </p>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Cakupan Pengawasan
                  </p>
                  <p className="mt-2 text-base font-semibold text-slate-900">
                    Sesuai Izin Folder
                  </p>
                </div>
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                  <HardDrive className="h-4 w-4" aria-hidden="true" />
                </div>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Statistik dihitung hanya dari folder yang diizinkan.
              </p>
            </CardContent>
          </Card>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <span>Distribusi per Kategori Dokumen</span>
            </CardTitle>
            <CardDescription>
              Jumlah folder aktif dan dokumen aktif pada tiap kategori.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.byCategory.length === 0 ? (
              <EmptyState
                icon={BarChart3}
                title="Belum ada data kategori"
                description="Ringkasan akan muncul setelah folder dan dokumen dibuat."
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3.5 py-2.5 font-semibold">Kategori</th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">
                        Folder
                      </th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">
                        Dokumen
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {data.byCategory.map((row) => (
                      <tr key={row.categoryName}>
                        <td className="px-3.5 py-2.5 font-medium text-slate-900">
                          {row.categoryName}
                        </td>
                        <td className="px-3.5 py-2.5 text-right text-slate-600">
                          {row.folderCount}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-medium text-slate-900">
                          {row.documentCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Aktivitas Pengawasan Terbaru</CardTitle>
            <CardDescription>
              12 aktivitas terbaru yang tercatat pada folder yang diizinkan.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.recentActivities.length === 0 ? (
              <EmptyState
                icon={FileText}
                title="Belum ada aktivitas terbaru"
                description="Riwayat unggahan, unduhan, dan perubahan folder akan tampil di sini."
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {data.recentActivities.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="info">
                          {AUDIT_ACTION_LABELS[item.action] ?? item.action}
                        </Badge>
                        <span className="text-xs font-medium text-slate-800">
                          {item.actor_name ?? "Sistem"}
                        </span>
                        {item.actor_role ? (
                          <span className="text-[11px] text-slate-500">
                            ({ROLE_LABELS[item.actor_role]})
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {formatTanggalWaktuIndonesia(item.created_at)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
