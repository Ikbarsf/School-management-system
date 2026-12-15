import type {
  EffectiveFolderPermissions,
  FolderPermissionRecord,
  FolderRecord,
  ProfileRecord,
} from "@/types/database";

export const EMPTY_FOLDER_PERMISSIONS: EffectiveFolderPermissions = {
  can_view: false,
  can_download: false,
  can_upload: false,
  can_manage: false,
};

export interface FolderTreeNode {
  folder: FolderRecord;
  permissions: EffectiveFolderPermissions;
  children: FolderTreeNode[];
}

export function normalizePermissionFlags(
  flags: EffectiveFolderPermissions
): EffectiveFolderPermissions {
  if (flags.can_manage) {
    return {
      can_view: true,
      can_download: true,
      can_upload: true,
      can_manage: true,
    };
  }
  return {
    can_view: Boolean(flags.can_view),
    can_download: Boolean(flags.can_download),
    can_upload: Boolean(flags.can_upload),
    can_manage: false,
  };
}

/**
 * Mengambil rantai folder dari target menuju root: [folder, parent, ..., root].
 */
export function getFolderAncestorChain(
  folderId: string,
  foldersById: ReadonlyMap<string, Pick<FolderRecord, "id" | "parent_id">>
): string[] {
  const chain: string[] = [];
  const visited = new Set<string>();
  let currentId: string | null = folderId;

  while (currentId && !visited.has(currentId) && chain.length < 32) {
    const folder = foldersById.get(currentId);
    if (!folder) break;
    visited.add(currentId);
    chain.push(currentId);
    currentId = folder.parent_id;
  }

  return chain;
}

/**
 * Evaluasi effective permission konsisten dengan fungsi SQL `effective_folder_permissions`:
 * - Pengguna nonaktif tidak memiliki izin sama sekali.
 * - Grant user terdekat dan grant role terdekat diwariskan dari induk kecuali ada override eksplisit di subfolder.
 * - `can_manage` selalu mencakup `can_view`, `can_download`, dan `can_upload`.
 * - `can_upload` saja tidak otomatis memberikan `can_view`.
 */
export function resolveEffectiveFolderPermissions(
  folderId: string,
  foldersById: ReadonlyMap<string, Pick<FolderRecord, "id" | "parent_id">>,
  grants: readonly Pick<
    FolderPermissionRecord,
    | "folder_id"
    | "principal_type"
    | "principal_role"
    | "principal_user_id"
    | "can_view"
    | "can_download"
    | "can_upload"
    | "can_manage"
  >[],
  user: Pick<ProfileRecord, "id" | "role" | "is_active"> | null | undefined
): EffectiveFolderPermissions {
  if (!user || !user.is_active) {
    return EMPTY_FOLDER_PERMISSIONS;
  }

  if (user.role === "admin") {
    return {
      can_view: true,
      can_download: true,
      can_upload: true,
      can_manage: true,
    };
  }

  const chain = getFolderAncestorChain(folderId, foldersById);
  if (chain.length === 0) {
    return EMPTY_FOLDER_PERMISSIONS;
  }

  let userGrant: EffectiveFolderPermissions | null = null;
  let roleGrant: EffectiveFolderPermissions | null = null;

  for (const currentFolderId of chain) {
    if (!userGrant) {
      const foundUserGrant = grants.find(
        (g) =>
          g.folder_id === currentFolderId &&
          g.principal_type === "user" &&
          g.principal_user_id === user.id
      );
      if (foundUserGrant) {
        userGrant = normalizePermissionFlags({
          can_view: foundUserGrant.can_view,
          can_download: foundUserGrant.can_download,
          can_upload: foundUserGrant.can_upload,
          can_manage: foundUserGrant.can_manage,
        });
      }
    }

    if (!roleGrant) {
      const foundRoleGrant = grants.find(
        (g) =>
          g.folder_id === currentFolderId &&
          g.principal_type === "role" &&
          g.principal_role === user.role
      );
      if (foundRoleGrant) {
        roleGrant = normalizePermissionFlags({
          can_view: foundRoleGrant.can_view,
          can_download: foundRoleGrant.can_download,
          can_upload: foundRoleGrant.can_upload,
          can_manage: foundRoleGrant.can_manage,
        });
      }
    }

    if (userGrant && roleGrant) break;
  }

  return normalizePermissionFlags({
    can_view: Boolean(userGrant?.can_view || roleGrant?.can_view),
    can_download: Boolean(userGrant?.can_download || roleGrant?.can_download),
    can_upload: Boolean(userGrant?.can_upload || roleGrant?.can_upload),
    can_manage: Boolean(userGrant?.can_manage || roleGrant?.can_manage),
  });
}

/**
 * Membangun tree hanya dari folder yang terlihat oleh pengguna.
 * Jika induk suatu folder tidak terlihat (dibatasi), folder anak dipromosikan ke tingkat atas agar nama induk sensitif tidak bocor.
 */
export function buildVisibleFolderTree(
  visibleFolders: readonly FolderRecord[],
  permissionsByFolderId: ReadonlyMap<string, EffectiveFolderPermissions>
): FolderTreeNode[] {
  const sorted = [...visibleFolders].sort((a, b) =>
    a.name.localeCompare(b.name, "id-ID")
  );
  const nodeMap = new Map<string, FolderTreeNode>();

  for (const folder of sorted) {
    nodeMap.set(folder.id, {
      folder,
      permissions:
        permissionsByFolderId.get(folder.id) ?? EMPTY_FOLDER_PERMISSIONS,
      children: [],
    });
  }

  const roots: FolderTreeNode[] = [];

  for (const folder of sorted) {
    const node = nodeMap.get(folder.id)!;
    if (folder.parent_id && nodeMap.has(folder.parent_id)) {
      nodeMap.get(folder.parent_id)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  return roots;
}

/**
 * Membangun breadcrumb hanya melalui folder yang diizinkan untuk pengguna.
 */
export function getVisibleBreadcrumbPath(
  folderId: string,
  visibleFoldersById: ReadonlyMap<string, FolderRecord>
): FolderRecord[] {
  const trail: FolderRecord[] = [];
  const visited = new Set<string>();
  let current = visibleFoldersById.get(folderId);

  while (current && !visited.has(current.id) && trail.length < 32) {
    visited.add(current.id);
    trail.unshift(current);
    current = current.parent_id
      ? visibleFoldersById.get(current.parent_id)
      : undefined;
  }

  return trail;
}
