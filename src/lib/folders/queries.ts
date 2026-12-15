import "server-only";

import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type {
  AppRole,
  DocumentCategoryRecord,
  EffectiveFolderPermissions,
  FolderPermissionRecord,
  FolderRecord,
  ProfileRecord,
} from "@/types/database";
import { EMPTY_FOLDER_PERMISSIONS } from "./permissions";

export interface AssignableUserOption {
  id: string;
  full_name: string;
  email: string;
  role: AppRole;
}

export interface FolderWorkspaceData {
  folders: FolderRecord[];
  categories: DocumentCategoryRecord[];
  effectivePermissionsByFolder: Record<string, EffectiveFolderPermissions>;
  explicitGrantsByFolder: Record<string, FolderPermissionRecord[]>;
  assignableUsers: AssignableUserOption[];
}

export async function getVisibleFoldersCount(): Promise<number> {
  const supabase = await createServerSupabaseClient();
  const { count, error } = await supabase
    .from("folders")
    .select("id", { count: "exact", head: true })
    .eq("is_archived", false);

  if (error) return 0;
  return count ?? 0;
}

export async function getAllCategories(): Promise<{
  categories: DocumentCategoryRecord[];
  error: string | null;
}> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("document_categories")
    .select("*")
    .order("name", { ascending: true });

  if (error) {
    return {
      categories: [],
      error: "Gagal memuat daftar kategori dokumen.",
    };
  }

  return { categories: data ?? [], error: null };
}

export async function getFolderWorkspaceData(
  profile: ProfileRecord
): Promise<{ data: FolderWorkspaceData | null; error: string | null }> {
  const supabase = await createServerSupabaseClient();

  const [foldersRes, categoriesRes] = await Promise.all([
    supabase.from("folders").select("*").order("name", { ascending: true }),
    supabase
      .from("document_categories")
      .select("*")
      .order("name", { ascending: true }),
  ]);

  if (foldersRes.error || categoriesRes.error) {
    return {
      data: null,
      error:
        "Gagal memuat struktur folder. Pastikan migrasi database Fase 2 sudah diterapkan.",
    };
  }

  const folders = foldersRes.data ?? [];
  const categories = categoriesRes.data ?? [];

  // Ambil effective permission untuk setiap folder yang terlihat menggunakan fungsi SQL
  const permissionEntries = await Promise.all(
    folders.map(async (folder) => {
      const { data: effRows, error: effErr } = await supabase.rpc(
        "effective_folder_permissions",
        {
          p_folder_id: folder.id,
        }
      );

      if (effErr || !effRows || effRows.length === 0) {
        return [folder.id, EMPTY_FOLDER_PERMISSIONS] as const;
      }

      return [folder.id, effRows[0]] as const;
    })
  );

  const effectivePermissionsByFolder: Record<
    string,
    EffectiveFolderPermissions
  > = Object.fromEntries(permissionEntries);

  // Ambil daftar permission eksplisit untuk folder yang dapat dikelola pengguna (RLS memfilter otomatis)
  const { data: grantRows } = await supabase
    .from("folder_permissions")
    .select("*")
    .order("principal_type", { ascending: true });

  const explicitGrantsByFolder: Record<string, FolderPermissionRecord[]> = {};
  for (const grant of grantRows ?? []) {
    if (!explicitGrantsByFolder[grant.folder_id]) {
      explicitGrantsByFolder[grant.folder_id] = [];
    }
    explicitGrantsByFolder[grant.folder_id].push(grant);
  }

  // Ambil daftar user aktif untuk dropdown delegasi hanya jika Admin atau punya hak manage minimal 1 folder
  const canManageAnyFolder =
    profile.role === "admin" ||
    Object.values(effectivePermissionsByFolder).some((perm) => perm.can_manage);

  let assignableUsers: AssignableUserOption[] = [];
  if (canManageAnyFolder) {
    if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const admin = createAdminSupabaseClient();
      const { data: userRows } = await admin
        .from("profiles")
        .select("id, full_name, email, role")
        .eq("is_active", true)
        .order("full_name", { ascending: true });
      assignableUsers = userRows ?? [];
    } else if (profile.role === "admin") {
      const { data: userRows } = await supabase
        .from("profiles")
        .select("id, full_name, email, role")
        .eq("is_active", true)
        .order("full_name", { ascending: true });
      assignableUsers = userRows ?? [];
    }
  }

  return {
    data: {
      folders,
      categories,
      effectivePermissionsByFolder,
      explicitGrantsByFolder,
      assignableUsers,
    },
    error: null,
  };
}
