"use server";

import { revalidatePath } from "next/cache";
import { recordAuditLog } from "@/lib/audit/service";
import { requireActiveProfile } from "@/lib/auth/session";
import {
  moveDocumentSchema,
  renameDocumentSchema,
} from "@/lib/documents/schemas";
import {
  createFolderSchema,
  updateFolderSchema,
  upsertFolderPermissionSchema,
} from "@/lib/folders/schemas";
import {
  deleteDriveFile,
  moveDriveFile,
  renameDriveFile,
} from "@/lib/google-drive/drive-api";
import {
  ensureAppFolderSyncedToDrive,
  getAuthorizedDriveContext,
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

  await recordAuditLog({
    actorId: profile.id,
    actorName: profile.full_name,
    actorRole: profile.role,
    action: "folder.create",
    entityType: "folder",
    entityId: data.id,
    folderId: data.id,
    metadata: { folderName: name, parentId, categoryId },
  });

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
  const { data: existingFolder } = await supabase
    .from("folders")
    .select("drive_folder_id, name")
    .eq("id", folderId)
    .maybeSingle();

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

  if (existingFolder?.drive_folder_id && existingFolder.name !== name) {
    const driveSummary = await getDriveIntegrationSummary().catch(() => null);
    if (driveSummary?.summary.status === "connected") {
      const ctx = await getAuthorizedDriveContext().catch(() => null);
      if (ctx) {
        await renameDriveFile({
          accessToken: ctx.accessToken,
          driveFileId: existingFolder.drive_folder_id,
          newName: name,
        }).catch(() => undefined);
      }
    }
  }

  await recordAuditLog({
    actorId: profile.id,
    actorName: profile.full_name,
    actorRole: profile.role,
    action: "folder.update",
    entityType: "folder",
    entityId: folderId,
    folderId,
    metadata: {
      previousName: existingFolder?.name ?? null,
      newName: name,
      categoryId,
    },
  });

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

  await recordAuditLog({
    actorId: profile.id,
    actorName: profile.full_name,
    actorRole: profile.role,
    action: nextArchived ? "folder.archive" : "folder.restore",
    entityType: "folder",
    entityId: folderId,
    folderId,
    metadata: { isArchived: nextArchived },
  });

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

  await recordAuditLog({
    actorId: profile.id,
    actorName: profile.full_name,
    actorRole: profile.role,
    action: "folder.delete",
    entityType: "folder",
    entityId: folderId,
    folderId: targetFolder.parent_id,
    metadata: { folderName: targetFolder.name },
  });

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

  await recordAuditLog({
    actorId: profile.id,
    actorName: profile.full_name,
    actorRole: profile.role,
    action: "permission.upsert",
    entityType: "folder_permission",
    entityId: existingId ?? data.folderId,
    folderId: data.folderId,
    metadata: {
      principalType: data.principalType,
      principalRole: data.principalRole,
      principalUserId: data.principalUserId,
      canView: data.canView,
      canDownload: data.canDownload,
      canUpload: data.canUpload,
      canManage: data.canManage,
    },
  });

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

  await recordAuditLog({
    actorId: profile.id,
    actorName: profile.full_name,
    actorRole: profile.role,
    action: "permission.delete",
    entityType: "folder_permission",
    entityId: permissionId,
    folderId,
  });

  revalidatePath("/dokumen");

  return {
    status: "success",
    message:
      "Aturan khusus dihapus; folder kembali mengikuti izin dari folder induk (jika ada).",
    folderId,
  };
}

export async function renameDocumentAction(
  _prevState: FolderActionState,
  formData: FormData
): Promise<FolderActionState> {
  const profile = await requireActiveProfile();

  const parsed = renameDocumentSchema.safeParse({
    documentId: formData.get("documentId"),
    name: formData.get("name"),
    description: formData.get("description"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message:
        parsed.error.issues[0]?.message ??
        "Data pembaruan dokumen tidak valid.",
    };
  }

  const { documentId, name, description } = parsed.data;
  const supabase = await createServerSupabaseClient();

  const { data: doc } = await supabase
    .from("documents")
    .select("id, folder_id, name, drive_file_id, file_extension, status")
    .eq("id", documentId)
    .maybeSingle();

  if (!doc) {
    return {
      status: "error",
      message: "Dokumen tidak ditemukan atau Anda tidak memiliki akses.",
    };
  }

  const allowed = await canManageTargetFolder(doc.folder_id, profile.role);
  if (!allowed) {
    return {
      status: "error",
      message: "Anda tidak memiliki izin mengubah nama dokumen di folder ini.",
    };
  }

  if (doc.status === "upload_failed") {
    return {
      status: "error",
      message: "Dokumen dengan status gagal unggah tidak dapat diubah namanya.",
    };
  }

  const { error } = await supabase
    .from("documents")
    .update({ name, description })
    .eq("id", documentId);

  if (error) {
    return {
      status: "error",
      message: "Gagal memperbarui nama dokumen.",
    };
  }

  if (doc.drive_file_id && doc.name !== name) {
    const driveSummary = await getDriveIntegrationSummary().catch(() => null);
    if (driveSummary?.summary.status === "connected") {
      const ctx = await getAuthorizedDriveContext().catch(() => null);
      if (ctx) {
        const hasExt = name
          .toLowerCase()
          .endsWith(`.${doc.file_extension.toLowerCase()}`);
        const driveName = hasExt ? name : `${name}.${doc.file_extension}`;
        await renameDriveFile({
          accessToken: ctx.accessToken,
          driveFileId: doc.drive_file_id,
          newName: driveName,
        }).catch(() => undefined);
      }
    }
  }

  await recordAuditLog({
    actorId: profile.id,
    actorName: profile.full_name,
    actorRole: profile.role,
    action: "document.rename",
    entityType: "document",
    entityId: documentId,
    folderId: doc.folder_id,
    metadata: { previousName: doc.name, newName: name },
  });

  revalidatePath("/dokumen");
  revalidatePath("/dashboard");

  return {
    status: "success",
    message: `Dokumen berhasil diubah menjadi "${name}".`,
    folderId: doc.folder_id,
  };
}

export async function moveDocumentAction(
  _prevState: FolderActionState,
  formData: FormData
): Promise<FolderActionState> {
  const profile = await requireActiveProfile();

  const parsed = moveDocumentSchema.safeParse({
    documentId: formData.get("documentId"),
    targetFolderId: formData.get("targetFolderId"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message:
        parsed.error.issues[0]?.message ??
        "Data pemindahan dokumen tidak valid.",
    };
  }

  const { documentId, targetFolderId } = parsed.data;
  const supabase = await createServerSupabaseClient();

  const { data: doc } = await supabase
    .from("documents")
    .select("id, folder_id, name, drive_file_id, status")
    .eq("id", documentId)
    .maybeSingle();

  if (!doc) {
    return {
      status: "error",
      message: "Dokumen tidak ditemukan atau Anda tidak memiliki akses.",
    };
  }

  if (doc.folder_id === targetFolderId) {
    return {
      status: "error",
      message: "Dokumen sudah berada di folder tersebut.",
    };
  }

  if (doc.status === "upload_failed") {
    return {
      status: "error",
      message: "Dokumen gagal unggah tidak dapat dipindahkan.",
    };
  }

  const [canManageSource, canManageTarget] = await Promise.all([
    canManageTargetFolder(doc.folder_id, profile.role),
    canManageTargetFolder(targetFolderId, profile.role),
  ]);

  if (!canManageSource || !canManageTarget) {
    return {
      status: "error",
      message:
        "Anda harus memiliki izin kelola pada folder asal dan folder tujuan.",
    };
  }

  const { data: targetFolder } = await supabase
    .from("folders")
    .select("id, name, is_archived, drive_folder_id")
    .eq("id", targetFolderId)
    .maybeSingle();

  if (!targetFolder) {
    return {
      status: "error",
      message: "Folder tujuan tidak ditemukan.",
    };
  }

  if (targetFolder.is_archived) {
    return {
      status: "error",
      message: "Dokumen tidak dapat dipindahkan ke folder yang diarsipkan.",
    };
  }

  if (doc.drive_file_id) {
    try {
      const { accessToken } = await getAuthorizedDriveContext();
      const [sourceDriveFolderId, targetDriveFolderId] = await Promise.all([
        ensureAppFolderSyncedToDrive(doc.folder_id),
        ensureAppFolderSyncedToDrive(targetFolderId),
      ]);

      await moveDriveFile({
        accessToken,
        driveFileId: doc.drive_file_id,
        addParentId: targetDriveFolderId,
        removeParentIds: [sourceDriveFolderId],
      });
    } catch (err) {
      return {
        status: "error",
        message:
          err instanceof Error
            ? `Gagal memindahkan berkas di Google Drive: ${err.message}`
            : "Gagal memindahkan berkas di Google Drive.",
      };
    }
  }

  const { error } = await supabase
    .from("documents")
    .update({ folder_id: targetFolderId })
    .eq("id", documentId);

  if (error) {
    return {
      status: "error",
      message: "Gagal memperbarui lokasi folder dokumen di database.",
    };
  }

  await recordAuditLog({
    actorId: profile.id,
    actorName: profile.full_name,
    actorRole: profile.role,
    action: "document.move",
    entityType: "document",
    entityId: documentId,
    folderId: targetFolderId,
    metadata: {
      documentName: doc.name,
      fromFolderId: doc.folder_id,
      toFolderId: targetFolderId,
      toFolderName: targetFolder.name,
    },
  });

  revalidatePath("/dokumen");
  revalidatePath("/dashboard");

  return {
    status: "success",
    message: `Dokumen "${doc.name}" berhasil dipindahkan ke "${targetFolder.name}".`,
    folderId: targetFolderId,
  };
}

export async function toggleArchiveDocumentAction(
  _prevState: FolderActionState,
  formData: FormData
): Promise<FolderActionState> {
  const profile = await requireActiveProfile();
  const documentId = formData.get("documentId");
  const nextStatus =
    formData.get("nextStatus") === "archived" ? "archived" : "active";

  if (typeof documentId !== "string" || documentId.trim().length === 0) {
    return { status: "error", message: "ID dokumen tidak valid." };
  }

  const supabase = await createServerSupabaseClient();
  const { data: doc } = await supabase
    .from("documents")
    .select("id, folder_id, name, status")
    .eq("id", documentId)
    .maybeSingle();

  if (!doc) {
    return {
      status: "error",
      message: "Dokumen tidak ditemukan atau Anda tidak memiliki akses.",
    };
  }

  if (doc.status === "upload_failed") {
    return {
      status: "error",
      message: "Dokumen gagal unggah tidak dapat diarsipkan.",
    };
  }

  const allowed = await canManageTargetFolder(doc.folder_id, profile.role);
  if (!allowed) {
    return {
      status: "error",
      message: "Anda tidak memiliki izin mengarsipkan dokumen di folder ini.",
    };
  }

  const { error } = await supabase
    .from("documents")
    .update({ status: nextStatus })
    .eq("id", documentId);

  if (error) {
    return {
      status: "error",
      message: "Gagal mengubah status arsip dokumen.",
    };
  }

  await recordAuditLog({
    actorId: profile.id,
    actorName: profile.full_name,
    actorRole: profile.role,
    action: nextStatus === "archived" ? "document.archive" : "document.restore",
    entityType: "document",
    entityId: documentId,
    folderId: doc.folder_id,
    metadata: { documentName: doc.name, status: nextStatus },
  });

  revalidatePath("/dokumen");
  revalidatePath("/dashboard");

  return {
    status: "success",
    message:
      nextStatus === "archived"
        ? `Dokumen "${doc.name}" berhasil diarsipkan.`
        : `Dokumen "${doc.name}" berhasil dipulihkan dari arsip.`,
    folderId: doc.folder_id,
  };
}

export async function deleteDocumentAction(
  _prevState: FolderActionState,
  formData: FormData
): Promise<FolderActionState> {
  const profile = await requireActiveProfile();
  const documentId = formData.get("documentId");

  if (typeof documentId !== "string" || documentId.trim().length === 0) {
    return { status: "error", message: "ID dokumen tidak valid." };
  }

  const supabase = await createServerSupabaseClient();
  const { data: doc } = await supabase
    .from("documents")
    .select("id, folder_id, name, drive_file_id, status")
    .eq("id", documentId)
    .maybeSingle();

  if (!doc) {
    return {
      status: "error",
      message: "Dokumen tidak ditemukan atau sudah dihapus.",
    };
  }

  const allowed = await canManageTargetFolder(doc.folder_id, profile.role);
  if (!allowed) {
    return {
      status: "error",
      message: "Anda tidak memiliki izin menghapus dokumen di folder ini.",
    };
  }

  if (doc.status === "upload_failed" && profile.role !== "admin") {
    return {
      status: "error",
      message: "Hanya Admin yang dapat membersihkan rekonsiliasi gagal unggah.",
    };
  }

  if (doc.status === "active") {
    return {
      status: "error",
      message:
        "Arsipkan dokumen terlebih dahulu sebelum melakukan penghapusan permanen.",
    };
  }

  if (doc.drive_file_id) {
    try {
      const { accessToken } = await getAuthorizedDriveContext();
      await deleteDriveFile({
        accessToken,
        driveFileId: doc.drive_file_id,
      });
    } catch (err) {
      return {
        status: "error",
        message:
          err instanceof Error
            ? `Gagal menghapus berkas fisik di Google Drive: ${err.message}`
            : "Gagal menghapus berkas fisik di Google Drive.",
      };
    }
  }

  const { error } = await supabase
    .from("documents")
    .delete()
    .eq("id", documentId);

  if (error) {
    return {
      status: "error",
      message: "Gagal menghapus metadata dokumen dari database.",
    };
  }

  await recordAuditLog({
    actorId: profile.id,
    actorName: profile.full_name,
    actorRole: profile.role,
    action: "document.delete",
    entityType: "document",
    entityId: documentId,
    folderId: doc.folder_id,
    metadata: { documentName: doc.name, previousStatus: doc.status },
  });

  revalidatePath("/dokumen");
  revalidatePath("/dashboard");

  return {
    status: "success",
    message: `Dokumen "${doc.name}" berhasil dihapus permanen.`,
    folderId: doc.folder_id,
  };
}
