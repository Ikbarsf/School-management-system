import Link from "next/link";
import { ShieldCheck } from "lucide-react";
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
import {
  AUDIT_ACTION_LABELS,
  type AuditLogPageResult,
} from "@/lib/audit/service";
import { formatTanggalWaktuIndonesia } from "@/lib/utils";
import { ROLE_LABELS } from "@/types/database";

interface AuditLogViewProps {
  result: AuditLogPageResult;
  filters: {
    action: string;
    entityType: string;
    dateFrom: string;
    dateTo: string;
  };
}

function buildAuditPageHref(
  filters: AuditLogViewProps["filters"],
  page: number
): string {
  const params = new URLSearchParams();
  if (filters.action) params.set("action", filters.action);
  if (filters.entityType) params.set("entity", filters.entityType);
  if (filters.dateFrom) params.set("from", filters.dateFrom);
  if (filters.dateTo) params.set("to", filters.dateTo);
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `/pengaturan/audit?${qs}` : "/pengaturan/audit";
}

function formatAuditMetadataSummary(
  metadata: Record<string, unknown> | null | undefined
): string {
  if (!metadata || Object.keys(metadata).length === 0) return "-";
  const preferredKeys = [
    "letterNumber",
    "templateName",
    "templateCode",
    "recipientName",
    "documentName",
    "folderName",
    "newName",
    "toFolderName",
    "categoryName",
    "targetName",
    "connectedEmail",
    "schoolName",
    "mode",
    "reason",
  ];
  const parts: string[] = [];
  for (const key of preferredKeys) {
    const val = metadata[key];
    if (typeof val === "string" && val.trim().length > 0) {
      parts.push(val);
    }
  }
  if (parts.length > 0) {
    return parts.slice(0, 3).join(" • ");
  }
  return Object.entries(metadata)
    .slice(0, 2)
    .map(([k, v]) => `${k}: ${String(v)}`)
    .join(" • ");
}

export function AuditLogView({ result, filters }: AuditLogViewProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-blue-600" aria-hidden="true" />
          <span>Riwayat Audit Sistem</span>
        </CardTitle>
        <CardDescription>
          Catatan aktivitas bersifat append-only (tidak dapat diubah atau
          dihapus). Menampilkan {result.totalCount} entri yang sesuai izin akses
          Anda.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <form
          method="get"
          action="/pengaturan/audit"
          className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 lg:grid-cols-5"
        >
          <div className="space-y-1">
            <label
              htmlFor="audit-action"
              className="block text-xs font-medium text-slate-700"
            >
              Jenis Aksi
            </label>
            <select
              id="audit-action"
              name="action"
              defaultValue={filters.action}
              className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <option value="">Semua Aksi</option>
              {Object.entries(AUDIT_ACTION_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="audit-entity"
              className="block text-xs font-medium text-slate-700"
            >
              Entitas
            </label>
            <select
              id="audit-entity"
              name="entity"
              defaultValue={filters.entityType}
              className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <option value="">Semua Entitas</option>
              <option value="document">Dokumen</option>
              <option value="letter">Surat</option>
              <option value="letter_template">Template Surat</option>
              <option value="folder">Folder</option>
              <option value="folder_permission">Hak Akses Folder</option>
              <option value="profile">Pengguna</option>
              <option value="drive_integration">Google Drive</option>
              <option value="school_settings">Profil Sekolah</option>
              <option value="document_category">Kategori Dokumen</option>
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="audit-from"
              className="block text-xs font-medium text-slate-700"
            >
              Dari Tanggal
            </label>
            <input
              id="audit-from"
              name="from"
              type="date"
              defaultValue={filters.dateFrom}
              className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="audit-to"
              className="block text-xs font-medium text-slate-700"
            >
              Sampai Tanggal
            </label>
            <input
              id="audit-to"
              name="to"
              type="date"
              defaultValue={filters.dateTo}
              className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            />
          </div>

          <div className="flex items-end gap-2">
            <button
              type="submit"
              className="inline-flex h-10 flex-1 cursor-pointer items-center justify-center rounded-lg bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700"
            >
              Terapkan
            </button>
            <Link
              href="/pengaturan/audit"
              className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Reset
            </Link>
          </div>
        </form>

        {result.error ? (
          <ErrorState
            title="Gagal memuat Audit Log"
            description={result.error}
          />
        ) : result.logs.length === 0 ? (
          <EmptyState
            icon={ShieldCheck}
            title="Belum ada catatan Audit Log"
            description="Aktivitas unggah, unduh, perubahan folder, hak akses, dan pengaturan akan tercatat otomatis di sini."
          />
        ) : (
          <div className="space-y-4">
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2.5 font-semibold">Waktu</th>
                    <th className="px-3.5 py-2.5 font-semibold">Pelaku</th>
                    <th className="px-3.5 py-2.5 font-semibold">Aktivitas</th>
                    <th className="px-3.5 py-2.5 font-semibold">Ringkasan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {result.logs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-slate-500">
                        {formatTanggalWaktuIndonesia(log.created_at)}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-medium text-slate-900">
                          {log.actor_name ?? "Sistem"}
                        </div>
                        {log.actor_role ? (
                          <div className="text-[11px] text-slate-500">
                            {ROLE_LABELS[log.actor_role]}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <Badge
                          variant={
                            log.action.includes("failed") ||
                            log.action.includes("delete")
                              ? "danger"
                              : log.action.includes("archive")
                                ? "warning"
                                : "info"
                          }
                        >
                          {AUDIT_ACTION_LABELS[log.action] ?? log.action}
                        </Badge>
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-700">
                        {formatAuditMetadataSummary(log.metadata)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {result.totalPages > 1 ? (
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>
                  Halaman {result.page} dari {result.totalPages} (
                  {result.totalCount} entri)
                </span>
                <div className="flex gap-2">
                  {result.page > 1 ? (
                    <Link
                      href={buildAuditPageHref(filters, result.page - 1)}
                      className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-white px-3 font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Sebelumnya
                    </Link>
                  ) : null}
                  {result.page < result.totalPages ? (
                    <Link
                      href={buildAuditPageHref(filters, result.page + 1)}
                      className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-white px-3 font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Berikutnya
                    </Link>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
