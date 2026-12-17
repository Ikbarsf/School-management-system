import "server-only";

import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type {
  AuditLogRecord,
  DocumentCategoryRecord,
  DocumentRecord,
  DocumentStatus,
  FolderRecord,
  ProfileRecord,
} from "@/types/database";

export interface DocumentListItem {
  id: string;
  folder_id: string;
  name: string;
  original_filename: string;
  description: string | null;
  mime_type: string;
  file_extension: string;
  file_size_bytes: number;
  uploaded_by: string;
  uploader_name: string;
  status: DocumentStatus;
  failure_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentQueryParams {
  folderId?: string | null;
  search?: string;
  categoryId?: string;
  status?: "active" | "archived" | "upload_failed" | "all";
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
}

export interface DocumentQueryResult {
  documents: DocumentListItem[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  error: string | null;
}

async function resolveUploaderNames(
  uploaderIds: readonly string[]
): Promise<Map<string, string>> {
  const uniqueIds = Array.from(new Set(uploaderIds.filter(Boolean)));
  const map = new Map<string, string>();
  if (uniqueIds.length === 0) return map;

  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const admin = createAdminSupabaseClient();
    const { data } = await admin
      .from("profiles")
      .select("id, full_name")
      .in("id", uniqueIds);

    for (const row of data ?? []) {
      map.set(row.id, row.full_name);
    }
    return map;
  }

  const supabase = await createServerSupabaseClient();
  const { data } = await supabase
    .from("profiles")
    .select("id, full_name")
    .in("id", uniqueIds);

  for (const row of data ?? []) {
    map.set(row.id, row.full_name);
  }
  return map;
}

export async function queryDocuments(
  params: DocumentQueryParams = {}
): Promise<DocumentQueryResult> {
  const pageSize = Math.min(Math.max(params.pageSize ?? 12, 1), 50);
  const page = Math.max(params.page ?? 1, 1);
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const supabase = await createServerSupabaseClient();

  // Jika filter categoryId diisi, cari folder yang terikat kategori tersebut (terfilter RLS)
  let categoryFolderIds: string[] | null = null;
  if (params.categoryId && params.categoryId.trim().length > 0) {
    const { data: catFolders } = await supabase
      .from("folders")
      .select("id")
      .eq("category_id", params.categoryId.trim());

    categoryFolderIds = (catFolders ?? []).map((f) => f.id);
    if (categoryFolderIds.length === 0) {
      return {
        documents: [],
        totalCount: 0,
        page,
        pageSize,
        totalPages: 1,
        error: null,
      };
    }
  }

  let query = supabase
    .from("documents")
    .select(
      "id, folder_id, name, original_filename, description, mime_type, file_extension, file_size_bytes, uploaded_by, status, failure_reason, created_at, updated_at",
      { count: "exact" }
    )
    .order("created_at", { ascending: false });

  if (params.folderId && params.folderId.trim().length > 0) {
    query = query.eq("folder_id", params.folderId.trim());
  }

  if (categoryFolderIds !== null) {
    query = query.in("folder_id", categoryFolderIds);
  }

  const statusFilter = params.status ?? "active";
  if (statusFilter !== "all") {
    query = query.eq("status", statusFilter);
  }

  if (params.search && params.search.trim().length > 0) {
    const q = params.search.trim().replace(/[%_]/g, "\\$&");
    query = query.or(`name.ilike.%${q}%,original_filename.ilike.%${q}%`);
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
      documents: [],
      totalCount: 0,
      page,
      pageSize,
      totalPages: 1,
      error:
        "Gagal memuat daftar dokumen. Pastikan migrasi database Fase 4 sudah dijalankan.",
    };
  }

  const rows = (data ?? []) as Omit<DocumentRecord, "drive_file_id">[];
  const uploaderNames = await resolveUploaderNames(
    rows.map((r) => r.uploaded_by)
  );

  const documents: DocumentListItem[] = rows.map((row) => ({
    ...row,
    uploader_name: uploaderNames.get(row.uploaded_by) ?? "Pengguna Sekolah",
  }));

  const totalCount = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  return {
    documents,
    totalCount,
    page,
    pageSize,
    totalPages,
    error: null,
  };
}

export interface DashboardDocumentSummary {
  visibleDocumentsCount: number;
  recentDocuments: (DocumentListItem & { folder_name: string })[];
  recentAuditLogs: AuditLogRecord[];
}

export async function getDashboardDocumentSummary(
  profile: ProfileRecord
): Promise<DashboardDocumentSummary> {
  const supabase = await createServerSupabaseClient();

  const [countRes, recentDocsRes, foldersRes] = await Promise.all([
    supabase
      .from("documents")
      .select("id", { count: "exact", head: true })
      .eq("status", "active"),
    supabase
      .from("documents")
      .select(
        "id, folder_id, name, original_filename, description, mime_type, file_extension, file_size_bytes, uploaded_by, status, failure_reason, created_at, updated_at"
      )
      .eq("status", "active")
      .order("created_at", { ascending: false })
      .limit(5),
    supabase.from("folders").select("id, name"),
  ]);

  const folderNameMap = new Map<string, string>(
    (foldersRes.data ?? []).map((f) => [f.id, f.name])
  );

  const rawDocs = (recentDocsRes.data ?? []) as Omit<
    DocumentRecord,
    "drive_file_id"
  >[];
  const uploaderNames = await resolveUploaderNames(
    rawDocs.map((d) => d.uploaded_by)
  );

  const recentDocuments = rawDocs.map((doc) => ({
    ...doc,
    uploader_name: uploaderNames.get(doc.uploaded_by) ?? "Pengguna Sekolah",
    folder_name: folderNameMap.get(doc.folder_id) ?? "Folder Sekolah",
  }));

  let recentAuditLogs: AuditLogRecord[] = [];
  if (profile.role !== "guru") {
    const { data: logs } = await supabase
      .from("audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(6);
    recentAuditLogs = logs ?? [];
  }

  return {
    visibleDocumentsCount: countRes.count ?? 0,
    recentDocuments,
    recentAuditLogs,
  };
}

export interface CategorySummaryRow {
  categoryName: string;
  folderCount: number;
  documentCount: number;
}

export interface SummaryReportData {
  activeFoldersCount: number;
  archivedFoldersCount: number;
  activeDocumentsCount: number;
  archivedDocumentsCount: number;
  failedDocumentsCount: number;
  totalSizeBytes: number;
  byCategory: CategorySummaryRow[];
  recentActivities: AuditLogRecord[];
  error: string | null;
}

export async function getSummaryReportData(
  profile: ProfileRecord
): Promise<SummaryReportData> {
  const supabase = await createServerSupabaseClient();

  const [foldersRes, categoriesRes, docsRes, logsRes] = await Promise.all([
    supabase.from("folders").select("id, category_id, is_archived"),
    supabase.from("document_categories").select("id, name"),
    supabase.from("documents").select("id, folder_id, status, file_size_bytes"),
    supabase
      .from("audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(12),
  ]);

  if (foldersRes.error || docsRes.error) {
    return {
      activeFoldersCount: 0,
      archivedFoldersCount: 0,
      activeDocumentsCount: 0,
      archivedDocumentsCount: 0,
      failedDocumentsCount: 0,
      totalSizeBytes: 0,
      byCategory: [],
      recentActivities: [],
      error:
        "Gagal memuat laporan ringkasan. Pastikan migrasi database Fase 4 sudah diterapkan.",
    };
  }

  const folders = (foldersRes.data ?? []) as Pick<
    FolderRecord,
    "id" | "category_id" | "is_archived"
  >[];
  const categories = (categoriesRes.data ?? []) as Pick<
    DocumentCategoryRecord,
    "id" | "name"
  >[];
  const docs = (docsRes.data ?? []) as Pick<
    DocumentRecord,
    "id" | "folder_id" | "status" | "file_size_bytes"
  >[];

  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));
  const folderById = new Map(folders.map((f) => [f.id, f]));

  let activeFoldersCount = 0;
  let archivedFoldersCount = 0;
  for (const folder of folders) {
    if (folder.is_archived) archivedFoldersCount += 1;
    else activeFoldersCount += 1;
  }

  let activeDocumentsCount = 0;
  let archivedDocumentsCount = 0;
  let failedDocumentsCount = 0;
  let totalSizeBytes = 0;
  const docCountByCategory = new Map<string, number>();

  for (const doc of docs) {
    if (doc.status === "active") {
      activeDocumentsCount += 1;
      totalSizeBytes += Number(doc.file_size_bytes ?? 0);
      const folder = folderById.get(doc.folder_id);
      const catKey =
        (folder?.category_id && categoryNameById.get(folder.category_id)) ||
        "Tanpa Kategori";
      docCountByCategory.set(catKey, (docCountByCategory.get(catKey) ?? 0) + 1);
    } else if (doc.status === "archived") {
      archivedDocumentsCount += 1;
    } else if (doc.status === "upload_failed" && profile.role === "admin") {
      failedDocumentsCount += 1;
    }
  }

  const folderCountByCategory = new Map<string, number>();
  for (const folder of folders) {
    if (folder.is_archived) continue;
    const catKey =
      (folder.category_id && categoryNameById.get(folder.category_id)) ||
      "Tanpa Kategori";
    folderCountByCategory.set(
      catKey,
      (folderCountByCategory.get(catKey) ?? 0) + 1
    );
  }

  const allCategoryNames = new Set([
    ...folderCountByCategory.keys(),
    ...docCountByCategory.keys(),
  ]);

  const byCategory: CategorySummaryRow[] = Array.from(allCategoryNames)
    .map((categoryName) => ({
      categoryName,
      folderCount: folderCountByCategory.get(categoryName) ?? 0,
      documentCount: docCountByCategory.get(categoryName) ?? 0,
    }))
    .sort((a, b) => b.documentCount - a.documentCount);

  return {
    activeFoldersCount,
    archivedFoldersCount,
    activeDocumentsCount,
    archivedDocumentsCount,
    failedDocumentsCount,
    totalSizeBytes,
    byCategory,
    recentActivities: logsRes.data ?? [],
    error: null,
  };
}
