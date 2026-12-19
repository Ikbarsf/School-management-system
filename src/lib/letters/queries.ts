import "server-only";

import { ensureDriveChildFolder } from "@/lib/google-drive/drive-api";
import {
  ensureAppFolderSyncedToDrive,
  getAuthorizedDriveContext,
} from "@/lib/google-drive/service";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type {
  FolderRecord,
  LetterRecord,
  LetterTemplateRecord,
  ProfileRecord,
} from "@/types/database";

export interface LetterArchiveFilterParams {
  q?: string;
  templateId?: string;
  status?: "all" | "draft" | "final";
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
}

export interface LetterWithCreator extends LetterRecord {
  creator_name: string | null;
  finalizer_name: string | null;
  archive_folder_name: string | null;
}

export interface LetterArchivePageResult {
  letters: LetterWithCreator[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  error: string | null;
}

export async function listLetterTemplates(profile: ProfileRecord): Promise<{
  templates: LetterTemplateRecord[];
  error: string | null;
}> {
  if (profile.role !== "admin" && profile.role !== "staff_tu") {
    return { templates: [], error: null };
  }

  const supabase = await createServerSupabaseClient();
  let query = supabase
    .from("letter_templates")
    .select("*")
    .order("is_active", { ascending: false })
    .order("name", { ascending: true });

  if (profile.role === "staff_tu") {
    query = query.eq("is_active", true);
  }

  const { data, error } = await query;

  if (error) {
    return {
      templates: [],
      error:
        "Gagal memuat template surat. Pastikan migrasi database Fase 5 (0006_phase5_letters_and_templates.sql) sudah dijalankan.",
    };
  }

  return { templates: data ?? [], error: null };
}

export async function listAssignableLetterArchiveFolders(
  profile: ProfileRecord
): Promise<
  Pick<FolderRecord, "id" | "name" | "parent_id" | "drive_folder_id">[]
> {
  if (profile.role !== "admin" && profile.role !== "staff_tu") {
    return [];
  }

  const supabase = await createServerSupabaseClient();
  const { data } = await supabase
    .from("folders")
    .select("id, name, parent_id, drive_folder_id")
    .eq("is_archived", false)
    .order("name", { ascending: true });

  return data ?? [];
}

export async function queryLettersArchive(
  params: LetterArchiveFilterParams = {}
): Promise<LetterArchivePageResult> {
  const pageSize = Math.min(Math.max(params.pageSize ?? 15, 1), 50);
  const page = Math.max(params.page ?? 1, 1);
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const supabase = await createServerSupabaseClient();
  let query = supabase
    .from("letters")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false });

  if (params.status && params.status !== "all") {
    query = query.eq("status", params.status);
  }

  if (params.templateId && params.templateId.trim().length > 0) {
    query = query.eq("template_id", params.templateId.trim());
  }

  if (params.dateFrom && params.dateFrom.trim().length > 0) {
    query = query.gte("letter_date", params.dateFrom.trim());
  }

  if (params.dateTo && params.dateTo.trim().length > 0) {
    query = query.lte("letter_date", params.dateTo.trim());
  }

  if (params.q && params.q.trim().length > 0) {
    const term = params.q.trim().replaceAll(",", " ");
    query = query.or(
      `letter_number.ilike.%${term}%,recipient_name.ilike.%${term}%,subject.ilike.%${term}%,template_name_snapshot.ilike.%${term}%`
    );
  }

  const { data, count, error } = await query.range(from, to);

  if (error) {
    return {
      letters: [],
      totalCount: 0,
      page,
      pageSize,
      totalPages: 1,
      error:
        "Gagal memuat arsip surat. Pastikan migrasi database Fase 5 (0006_phase5_letters_and_templates.sql) sudah diterapkan.",
    };
  }

  const rows = data ?? [];
  const profileIds = Array.from(
    new Set(
      rows
        .flatMap((r) => [r.created_by, r.finalized_by])
        .filter((id): id is string => Boolean(id))
    )
  );
  const folderIds = Array.from(
    new Set(
      rows
        .map((r) => r.archive_folder_id)
        .filter((id): id is string => Boolean(id))
    )
  );

  const nameMap = new Map<string, string>();
  const folderNameMap = new Map<string, string>();

  if (profileIds.length > 0 && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const admin = createAdminSupabaseClient();
    const { data: profiles } = await admin
      .from("profiles")
      .select("id, full_name")
      .in("id", profileIds);
    for (const p of profiles ?? []) {
      nameMap.set(p.id, p.full_name);
    }
  }

  if (folderIds.length > 0) {
    const { data: folders } = await supabase
      .from("folders")
      .select("id, name")
      .in("id", folderIds);
    for (const f of folders ?? []) {
      folderNameMap.set(f.id, f.name);
    }
  }

  const totalCount = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  return {
    letters: rows.map((row) => ({
      ...row,
      creator_name: nameMap.get(row.created_by) ?? null,
      finalizer_name: row.finalized_by
        ? (nameMap.get(row.finalized_by) ?? null)
        : null,
      archive_folder_name: row.archive_folder_id
        ? (folderNameMap.get(row.archive_folder_id) ?? null)
        : null,
    })),
    totalCount,
    page,
    pageSize,
    totalPages,
    error: null,
  };
}

export async function getDashboardLettersCount(
  profile: ProfileRecord
): Promise<number> {
  if (
    profile.role !== "admin" &&
    profile.role !== "staff_tu" &&
    profile.role !== "kepala_sekolah"
  ) {
    return 0;
  }

  const supabase = await createServerSupabaseClient();
  const { count, error } = await supabase
    .from("letters")
    .select("id", { count: "exact", head: true })
    .eq("status", "final");

  if (error) {
    return 0;
  }
  return count ?? 0;
}

export async function ensureSystemTemplateDriveFolder(): Promise<{
  accessToken: string;
  driveFolderId: string;
}> {
  const { accessToken, rootFolderId } = await getAuthorizedDriveContext();
  const systemFolder = await ensureDriveChildFolder({
    accessToken,
    parentDriveFolderId: rootFolderId,
    folderName: "_System Persuratan TU",
  });
  const templateFolder = await ensureDriveChildFolder({
    accessToken,
    parentDriveFolderId: systemFolder.id,
    folderName: "Template Surat",
  });

  return {
    accessToken,
    driveFolderId: templateFolder.id,
  };
}

export async function resolveLetterArchiveDriveFolder({
  archiveFolderId,
  year,
}: {
  archiveFolderId: string | null;
  year: number;
}): Promise<{
  accessToken: string;
  driveFolderId: string;
  resolvedArchiveFolderId: string | null;
}> {
  const { accessToken, rootFolderId } = await getAuthorizedDriveContext();
  const admin = createAdminSupabaseClient();

  if (archiveFolderId) {
    const { data: appFolder } = await admin
      .from("folders")
      .select("id, name, parent_id, drive_folder_id, is_archived")
      .eq("id", archiveFolderId)
      .maybeSingle();

    if (!appFolder || appFolder.is_archived) {
      throw new Error(
        "Folder arsip tujuan tidak ditemukan atau sudah diarsipkan."
      );
    }

    const syncedFolderId = await ensureAppFolderSyncedToDrive(appFolder.id);
    const yearFolder = await ensureDriveChildFolder({
      accessToken,
      parentDriveFolderId: syncedFolderId,
      folderName: String(year),
    });
    return {
      accessToken,
      driveFolderId: yearFolder.id,
      resolvedArchiveFolderId: appFolder.id,
    };
  }

  // Fallback: cari folder aplikasi "Surat Keluar" atau buat folder Drive terstruktur di bawah root aplikasi
  const { data: defaultAppFolder } = await admin
    .from("folders")
    .select("id, is_archived")
    .ilike("name", "Surat Keluar")
    .eq("is_archived", false)
    .limit(1)
    .maybeSingle();

  if (defaultAppFolder) {
    const syncedFolderId = await ensureAppFolderSyncedToDrive(
      defaultAppFolder.id
    );
    const yearFolder = await ensureDriveChildFolder({
      accessToken,
      parentDriveFolderId: syncedFolderId,
      folderName: String(year),
    });
    return {
      accessToken,
      driveFolderId: yearFolder.id,
      resolvedArchiveFolderId: defaultAppFolder.id,
    };
  }

  const tuFolder = await ensureDriveChildFolder({
    accessToken,
    parentDriveFolderId: rootFolderId,
    folderName: "Tata Usaha",
  });
  const outboxFolder = await ensureDriveChildFolder({
    accessToken,
    parentDriveFolderId: tuFolder.id,
    folderName: "Surat Keluar",
  });
  const yearFolder = await ensureDriveChildFolder({
    accessToken,
    parentDriveFolderId: outboxFolder.id,
    folderName: String(year),
  });

  return {
    accessToken,
    driveFolderId: yearFolder.id,
    resolvedArchiveFolderId: null,
  };
}
