"use server";

import { revalidatePath } from "next/cache";
import { requireActiveProfile } from "@/lib/auth/session";
import {
  createFolderSchema,
  updateFolderSchema,
  upsertFolderPermissionSchema,
} from "@/lib/folders/schemas";
import {
  ensureAppFolderSyncedToDrive,
  getDriveIntegrationSummary,
} from "@/lib/google-drive/service";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export interface FolderActionState {
  status: "idle" | "success" | "error";
  message: string | null;
  folderId?: string | null;
}

async function canManageTargetFolder(
  folderId: string,
  role: string
): Promise<boolean> {
  if (role === "admin") return true;
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc("can_manage_folder", {
    p_folder_id: folderId,
  });
  if (error) return false;
  return Boolean(data);
}

export async function createFolderAction(
  _prevState: FolderActionState,
  formData: FormData
): Promise<FolderActionState> {
  const profile = await requireActiveProfile();

  const rawParentId = formData.get("parentId");
  const rawCategoryId = formData.get("categoryId");

  const parsed = createFolderSchema.safeParse({
    parentId:
      typeof rawParentId === "string" && rawParentId.trim().length > 0
        ? rawParentId
        : null,
    categoryId:
      typeof rawCategoryId === "string" && rawCategoryId.trim().length > 0
        ? rawCategoryId
        : null,
    name: formData.get("name"),
    description: formData.get("description"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Data folder tidak valid.",
    };
  }

  const { parentId, categoryId, name, description } = parsed.data;

  if (!parentId && profile.role !== "admin") {
    return {
      status: "error",
      message: "Hanya Admin yang dapat membuat Folder Utama (root).",
    };
  }

  if (parentId) {
    const allowed = await canManageTargetFolder(parentId, profile.role);
    if (!allowed) {
      return {
        status: "error",
        message: "Anda tidak memiliki izin membuat subfolder di folder ini.",
      };
    }
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("folders")
    .insert({
      parent_id: parentId,
      category_id: categoryId,
      name,
      description,
      created_by: profile.id,
      is_archived: false,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") {
      return {
        status: "error",
        message:
          "Nama folder tersebut sudah ada di lokasi yang sama. Gunakan nama lain.",
      };
    }
    return {
      status: "error",
      message: error.message.includes("Forbidden")
        ? error.message
        : "Gagal membuat folder baru.",
    };
  }

  // Jika Google Drive sudah terhubung, buat folder padanan di Drive secara otomatis
  const driveSummary = await getDriveIntegrationSummary().catch(() => null);
  if (driveSummary?.summary.status === "connected") {
    await ensureAppFolderSyncedToDrive(data.id).catch(() => undefined);
  }

  revalidatePath("/dokumen");
  revalidatePath("/dashboard");

  return {
    status: "success",
    message: `Folder "${name}" berhasil dibuat.`,
    folderId: data.id,
  };
}

export async function updateFolderAction(
  _prevState: FolderActionState,
  formData: FormData
): Promise<FolderActionState> {
  const profile = await requireActiveProfile();

  const rawCategoryId = formData.get("categoryId");

  const parsed = updateFolderSchema.safeParse({
    folderId: formData.get("folderId"),
    categoryId:
      typeof rawCategoryId === "string" && rawCategoryId.trim().length > 0
        ? rawCategoryId
        : null,
    name: formData.get("name"),
    description: formData.get("description"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message:
        parsed.error.issues[0]?.message ?? "Data pembaruan folder tidak valid.",
    };
  }

  const { folderId, categoryId, name, description } = parsed.data;

  const allowed = await canManageTargetFolder(folderId, profile.role);
  if (!allowed) {
    return {
      status: "error",
      message: "Anda tidak memiliki izin mengubah folder ini.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("folders")
    .update({
      name,
      category_id: categoryId,
      description,
    })
    .eq("id", folderId);

  if (error) {
    if (error.code === "23505") {
      return {
        status: "error",
        message:
          "Nama folder tersebut sudah digunakan pada folder induk yang sama.",
      };
    }
    return {
      status: "error",
      message: "Gagal memperbarui informasi folder.",
    };
  }

  revalidatePath("/dokumen");

  return {
    status: "success",
    message: `Folder "${name}" berhasil diperbarui.`,
    folderId,
  };
}

export async function toggleArchiveFolderAction(
  _prevState: FolderActionState,
  formData: FormData
): Promise<FolderActionState> {
  const profile = await requireActiveProfile();
  const folderId = formData.get("folderId");
  const nextArchived = formData.get("nextArchived") === "true";

  if (typeof folderId !== "string" || folderId.trim().length === 0) {
    return { status: "error", message: "ID folder tidak valid." };
  }

  const allowed = await canManageTargetFolder(folderId, profile.role);
  if (!allowed) {
    return {
      status: "error",
      message: "Anda tidak memiliki izin mengarsipkan folder ini.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("folders")
    .update({ is_archived: nextArchived })
    .eq("id", folderId);

  if (error) {
    return {
      status: "error",
      message: "Gagal mengubah status arsip folder.",
    };
  }

  revalidatePath("/dokumen");
  revalidatePath("/dashboard");

  return {
    status: "success",
    message: nextArchived
      ? "Folder berhasil diarsipkan."
      : "Folder berhasil dipulihkan dari arsip.",
    folderId,
  };
}

export async function deleteFolderAction(
  _prevState: FolderActionState,
  formData: FormData
): Promise<FolderActionState> {
  const profile = await requireActiveProfile();
  const folderId = formData.get("folderId");

  if (typeof folderId !== "string" || folderId.trim().length === 0) {
    return { status: "error", message: "ID folder tidak valid." };
  }

  const allowed = await canManageTargetFolder(folderId, profile.role);
  if (!allowed) {
    return {
      status: "error",
      message: "Anda tidak memiliki izin menghapus folder ini.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data: targetFolder } = await supabase
    .from("folders")
    .select("id, parent_id, name")
    .eq("id", folderId)
    .maybeSingle();

  if (!targetFolder) {
    return {
      status: "error",
      message: "Folder tidak ditemukan atau sudah dihapus.",
    };
  }

  if (targetFolder.parent_id === null && profile.role !== "admin") {
    return {
      status: "error",
      message: "Hanya Admin yang dapat menghapus Folder Utama.",
    };
  }

  const { error } = await supabase.from("folders").delete().eq("id", folderId);

  if (error) {
    if (error.code === "23503") {
      return {
        status: "error",
        message:
          "Folder tidak dapat dihapus karena masih memiliki subfolder atau dokumen di dalamnya.",
      };
    }
    return {
      status: "error",
      message: "Gagal menghapus folder.",
    };
  }

  revalidatePath("/dokumen");
  revalidatePath("/dashboard");

  return {
    status: "success",
    message: `Folder "${targetFolder.name}" berhasil dihapus.`,
    folderId: targetFolder.parent_id,
  };
}

export async function upsertFolderPermissionAction(
  _prevState: FolderActionState,
  formData: FormData
): Promise<FolderActionState> {
  const profile = await requireActiveProfile();

  const rawRole = formData.get("principalRole");
  const rawUserId = formData.get("principalUserId");

  const parsed = upsertFolderPermissionSchema.safeParse({
    folderId: formData.get("folderId"),
    principalType: formData.get("principalType"),
    principalRole:
      typeof rawRole === "string" && rawRole.length > 0 ? rawRole : null,
    principalUserId:
      typeof rawUserId === "string" && rawUserId.length > 0 ? rawUserId : null,
    canView: formData.get("canView") === "on",
    canDownload: formData.get("canDownload") === "on",
    canUpload: formData.get("canUpload") === "on",
    canManage: formData.get("canManage") === "on",
  });

  if (!parsed.success) {
    return {
      status: "error",
      message:
        parsed.error.issues[0]?.message ??
        "Data permission folder tidak valid.",
    };
  }

  const data = parsed.data;

  const allowed = await canManageTargetFolder(data.folderId, profile.role);
  if (!allowed) {
    return {
      status: "error",
      message: "Anda tidak memiliki izin mengatur hak akses folder ini.",
    };
  }

  if (data.principalType === "role" && data.principalRole === "admin") {
    return {
      status: "error",
      message:
        "Admin selalu memiliki akses penuh secara otomatis dan tidak perlu diatur terpisah.",
    };
  }

  const supabase = await createServerSupabaseClient();

  let existingId: string | null = null;

  if (data.principalType === "role" && data.principalRole) {
    const { data: existing } = await supabase
      .from("folder_permissions")
      .select("id")
      .eq("folder_id", data.folderId)
      .eq("principal_type", "role")
      .eq("principal_role", data.principalRole)
      .maybeSingle();
    existingId = existing?.id ?? null;
  } else if (data.principalType === "user" && data.principalUserId) {
    const { data: existing } = await supabase
      .from("folder_permissions")
      .select("id")
      .eq("folder_id", data.folderId)
      .eq("principal_type", "user")
      .eq("principal_user_id", data.principalUserId)
      .maybeSingle();
    existingId = existing?.id ?? null;
  }

  if (existingId) {
    const { error } = await supabase
      .from("folder_permissions")
      .update({
        can_view: data.canView,
        can_download: data.canDownload,
        can_upload: data.canUpload,
        can_manage: data.canManage,
        granted_by: profile.id,
      })
      .eq("id", existingId);

    if (error) {
      return {
        status: "error",
        message: "Gagal memperbarui aturan akses folder.",
      };
    }
  } else {
    const { error } = await supabase.from("folder_permissions").insert({
      folder_id: data.folderId,
      principal_type: data.principalType,
      principal_role: data.principalRole,
      principal_user_id: data.principalUserId,
      can_view: data.canView,
      can_download: data.canDownload,
      can_upload: data.canUpload,
      can_manage: data.canManage,
      granted_by: profile.id,
    });

    if (error) {
      return {
        status: "error",
        message: "Gagal menyimpan aturan akses folder.",
      };
    }
  }

  revalidatePath("/dokumen");

  return {
    status: "success",
    message: "Hak akses folder berhasil disimpan.",
    folderId: data.folderId,
  };
}

export async function deleteFolderPermissionAction(
  _prevState: FolderActionState,
  formData: FormData
): Promise<FolderActionState> {
  const profile = await requireActiveProfile();
  const permissionId = formData.get("permissionId");
  const folderId = formData.get("folderId");

  if (
    typeof permissionId !== "string" ||
    permissionId.trim().length === 0 ||
    typeof folderId !== "string" ||
    folderId.trim().length === 0
  ) {
    return { status: "error", message: "Data aturan akses tidak valid." };
  }

  const allowed = await canManageTargetFolder(folderId, profile.role);
  if (!allowed) {
    return {
      status: "error",
      message: "Anda tidak memiliki izin menghapus aturan akses folder ini.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("folder_permissions")
    .delete()
    .eq("id", permissionId)
    .eq("folder_id", folderId);

  if (error) {
    return {
      status: "error",
      message: "Gagal menghapus aturan akses folder.",
    };
  }

  revalidatePath("/dokumen");

  return {
    status: "success",
    message:
      "Aturan khusus dihapus; folder kembali mengikuti izin dari folder induk (jika ada).",
    folderId,
  };
}
