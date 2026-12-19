import "server-only";

import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { AppRole, AuditLogRecord } from "@/types/database";

const SENSITIVE_KEY_PATTERN =
  /(token|secret|password|encryption|auth_tag|cookie|authorization|service_role|content|buffer)/i;

export function sanitizeAuditMetadata(
  input: Record<string, unknown> | undefined
): Record<string, unknown> {
  if (!input) return {};

  const cleanValue = (val: unknown, depth: number): unknown => {
    if (depth > 4) return "[truncated]";
    if (val === null || val === undefined) return null;
    if (
      typeof val === "string" ||
      typeof val === "number" ||
      typeof val === "boolean"
    ) {
      if (typeof val === "string" && val.length > 300) {
        return `${val.slice(0, 300)}...`;
      }
      return val;
    }
    if (Array.isArray(val)) {
      return val.slice(0, 20).map((item) => cleanValue(item, depth + 1));
    }
    if (typeof val === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        if (SENSITIVE_KEY_PATTERN.test(k)) {
          continue;
        }
        out[k] = cleanValue(v, depth + 1);
      }
      return out;
    }
    return String(val);
  };

  return cleanValue(input, 0) as Record<string, unknown>;
}

export interface RecordAuditLogInput {
  actorId?: string | null;
  actorName?: string | null;
  actorRole?: AppRole | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  folderId?: string | null;
  metadata?: Record<string, unknown>;
}

export async function recordAuditLog(
  input: RecordAuditLogInput
): Promise<void> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return;
  }

  try {
    const admin = createAdminSupabaseClient();
    const { error } = await admin.from("audit_logs").insert({
      actor_id: input.actorId ?? null,
      actor_name: input.actorName ?? null,
      actor_role: input.actorRole ?? null,
      action: input.action,
      entity_type: input.entityType,
      entity_id: input.entityId ?? null,
      folder_id: input.folderId ?? null,
      metadata: sanitizeAuditMetadata(input.metadata),
    });

    if (error) {
      console.error("[audit-log]", error.message);
    }
  } catch (err) {
    console.error(
      "[audit-log]",
      err instanceof Error ? err.message : "Gagal menulis audit log"
    );
  }
}

export interface AuditLogFilterParams {
  action?: string;
  entityType?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
}

export interface AuditLogPageResult {
  logs: AuditLogRecord[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  error: string | null;
}

export async function queryAuditLogs(
  params: AuditLogFilterParams = {}
): Promise<AuditLogPageResult> {
  const pageSize = Math.min(Math.max(params.pageSize ?? 20, 1), 100);
  const page = Math.max(params.page ?? 1, 1);
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const supabase = await createServerSupabaseClient();
  let query = supabase
    .from("audit_logs")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false });

  if (params.action && params.action.trim().length > 0) {
    query = query.eq("action", params.action.trim());
  }
  if (params.entityType && params.entityType.trim().length > 0) {
    query = query.eq("entity_type", params.entityType.trim());
  }
  if (params.dateFrom && params.dateFrom.trim().length > 0) {
    query = query.gte("created_at", `${params.dateFrom.trim()}T00:00:00.000Z`);
  }
  if (params.dateTo && params.dateTo.trim().length > 0) {
    query = query.lte("created_at", `${params.dateTo.trim()}T23:59:59.999Z`);
  }

  const { data, count, error } = await query.range(from, to);

  if (error) {
    return {
      logs: [],
      totalCount: 0,
      page,
      pageSize,
      totalPages: 1,
      error:
        "Gagal memuat Audit Log. Pastikan migrasi database Fase 4 sudah diterapkan.",
    };
  }

  const totalCount = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  return {
    logs: data ?? [],
    totalCount,
    page,
    pageSize,
    totalPages,
    error: null,
  };
}

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  "document.upload": "Unggah Dokumen",
  "document.upload_failed": "Gagal Unggah (Rekonsiliasi)",
  "document.download": "Unduh Dokumen",
  "document.preview": "Pratinjau Dokumen",
  "document.rename": "Ubah Nama Dokumen",
  "document.move": "Pindahkan Dokumen",
  "document.archive": "Arsipkan Dokumen",
  "document.restore": "Pulihkan Dokumen",
  "document.delete": "Hapus Dokumen",
  "folder.create": "Buat Folder",
  "folder.update": "Ubah Folder",
  "folder.archive": "Arsipkan Folder",
  "folder.restore": "Pulihkan Folder",
  "folder.delete": "Hapus Folder",
  "permission.upsert": "Atur Hak Akses Folder",
  "permission.delete": "Hapus Hak Akses Folder",
  "user.create": "Buat Akun Pengguna",
  "user.update": "Ubah Akun Pengguna",
  "drive.connect": "Hubungkan Google Drive",
  "drive.disconnect": "Putuskan Google Drive",
  "drive.sync_folders": "Sinkronisasi Folder Drive",
  "drive.self_test": "Uji Adapter Google Drive",
  "school_settings.update": "Ubah Profil Sekolah",
  "category.create": "Tambah Kategori Dokumen",
  "category.update": "Ubah Kategori Dokumen",
  "letter_template.create": "Unggah Template Surat",
  "letter_template.install_starters": "Pasang Starter Template Surat",
  "letter_template.update": "Ubah Template Surat",
  "letter_template.download": "Unduh Template Surat",
  "letter.create_draft": "Simpan Draft Surat",
  "letter.update_draft": "Ubah Draft Surat",
  "letter.delete_draft": "Hapus Draft Surat",
  "letter.finalize": "Finalisasi & Generate Surat",
  "letter.download": "Unduh Arsip Surat",
};
