"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  FolderLock,
  FolderOpen,
  FolderPlus,
  FolderTree,
  Home,
  Loader2,
  Pencil,
  Plus,
  Search,
  Shield,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { DocumentQueryResult } from "@/lib/documents/queries";
import {
  buildVisibleFolderTree,
  EMPTY_FOLDER_PERMISSIONS,
  getVisibleBreadcrumbPath,
  type FolderTreeNode,
} from "@/lib/folders/permissions";
import type { AssignableUserOption } from "@/lib/folders/queries";
import { cn, formatTanggalIndonesia } from "@/lib/utils";
import { DocumentPanel } from "./document-panel";
import { DocumentSearchPanel } from "./document-search-panel";
import {
  APP_ROLES,
  ROLE_LABELS,
  type DocumentCategoryRecord,
  type EffectiveFolderPermissions,
  type FolderPermissionRecord,
  type FolderRecord,
  type PrincipalType,
  type ProfileRecord,
} from "@/types/database";
import {
  createFolderAction,
  deleteFolderAction,
  deleteFolderPermissionAction,
  toggleArchiveFolderAction,
  updateFolderAction,
  upsertFolderPermissionAction,
  type FolderActionState,
} from "./actions";

const INITIAL_ACTION_STATE: FolderActionState = {
  status: "idle",
  message: null,
};

interface FolderWorkspaceProps {
  profile: ProfileRecord;
  folders: FolderRecord[];
  categories: DocumentCategoryRecord[];
  effectivePermissionsByFolder: Record<string, EffectiveFolderPermissions>;
  explicitGrantsByFolder: Record<string, FolderPermissionRecord[]>;
  assignableUsers: AssignableUserOption[];
  initialTab?: "folder" | "cari";
  initialSelectedFolderId: string | null;
  docStatusFilter: "active" | "archived" | "upload_failed";
  documentsResult: DocumentQueryResult;
  driveConnected: boolean;
  maxSizeBytes: number;
  searchFilters: {
    q: string;
    folder: string;
    cat: string;
    from: string;
    to: string;
  };
}

export function FolderWorkspace({
  profile,
  folders,
  categories,
  effectivePermissionsByFolder,
  explicitGrantsByFolder,
  assignableUsers,
  initialTab = "folder",
  initialSelectedFolderId,
  docStatusFilter,
  documentsResult,
  driveConnected,
  maxSizeBytes,
  searchFilters,
}: FolderWorkspaceProps) {
  const router = useRouter();
  const [isNavigating, startTransition] = React.useTransition();
  const isAdmin = profile.role === "admin";
  const canManageAny =
    isAdmin ||
    Object.values(effectivePermissionsByFolder).some((p) => p.can_manage);

  const [selectedFolderId, setSelectedFolderId] = React.useState<string | null>(
    initialSelectedFolderId
  );
  const [prevInitialFolderId, setPrevInitialFolderId] = React.useState<
    string | null
  >(initialSelectedFolderId);

  if (initialSelectedFolderId !== prevInitialFolderId) {
    setPrevInitialFolderId(initialSelectedFolderId);
    setSelectedFolderId(initialSelectedFolderId);
  }
  const [expandedIds, setExpandedIds] = React.useState<Set<string>>(
    () => new Set()
  );
  const [searchQuery, setSearchQuery] = React.useState("");
  const [showArchived, setShowArchived] = React.useState(false);

  // Form panels state
  const [createParentId, setCreateParentId] = React.useState<
    string | null | undefined
  >(undefined); // undefined = tertutup, null = root, string = parentId
  const [editingFolder, setEditingFolder] = React.useState<FolderRecord | null>(
    null
  );
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(
    null
  );

  // Permission form controlled state
  const [principalType, setPrincipalType] =
    React.useState<PrincipalType>("role");
  const [permView, setPermView] = React.useState(true);
  const [permDownload, setPermDownload] = React.useState(true);
  const [permUpload, setPermUpload] = React.useState(false);
  const [permManage, setPermManage] = React.useState(false);

  const searchInputRef = React.useRef<HTMLInputElement>(null);

  const navigateWithParams = React.useCallback(
    (nextParams: URLSearchParams) => {
      const qs = nextParams.toString();
      startTransition(() => {
        router.push(qs ? `/dokumen?${qs}` : "/dokumen", { scroll: false });
      });
    },
    [router]
  );

  const switchTab = React.useCallback(
    (tab: "folder" | "cari") => {
      const params = new URLSearchParams();
      if (tab === "cari") {
        params.set("tab", "cari");
      } else if (selectedFolderId) {
        params.set("folderId", selectedFolderId);
      }
      navigateWithParams(params);
    },
    [navigateWithParams, selectedFolderId]
  );

  // Lookup maps
  const categoriesById = React.useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const activeCategories = React.useMemo(
    () => categories.filter((c) => c.is_active),
    [categories]
  );

  const usersById = React.useMemo(
    () => new Map(assignableUsers.map((u) => [u.id, u])),
    [assignableUsers]
  );

  const visibleFolders = React.useMemo(() => {
    return folders.filter((folder) => {
      if (!showArchived && folder.is_archived) return false;
      return true;
    });
  }, [folders, showArchived]);

  const visibleFoldersById = React.useMemo(
    () => new Map(visibleFolders.map((f) => [f.id, f])),
    [visibleFolders]
  );

  const permissionsMap = React.useMemo(() => {
    const map = new Map<string, EffectiveFolderPermissions>();
    for (const [id, perm] of Object.entries(effectivePermissionsByFolder)) {
      map.set(id, perm);
    }
    return map;
  }, [effectivePermissionsByFolder]);

  const treeNodes = React.useMemo(
    () => buildVisibleFolderTree(visibleFolders, permissionsMap),
    [visibleFolders, permissionsMap]
  );

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const filteredFolders = React.useMemo(() => {
    if (!normalizedSearch) return [];
    return visibleFolders.filter((f) =>
      f.name.toLowerCase().includes(normalizedSearch)
    );
  }, [visibleFolders, normalizedSearch]);

  const selectedFolder = selectedFolderId
    ? (visibleFoldersById.get(selectedFolderId) ?? null)
    : null;

  const selectedPermissions: EffectiveFolderPermissions = selectedFolder
    ? (permissionsMap.get(selectedFolder.id) ?? EMPTY_FOLDER_PERMISSIONS)
    : {
        can_view: true,
        can_download: false,
        can_upload: false,
        can_manage: isAdmin,
      };

  const canManageSelected =
    selectedFolder !== null && (isAdmin || selectedPermissions.can_manage);

  const breadcrumbTrail = React.useMemo(() => {
    if (!selectedFolder) return [];
    return getVisibleBreadcrumbPath(selectedFolder.id, visibleFoldersById);
  }, [selectedFolder, visibleFoldersById]);

  const currentChildren = React.useMemo(() => {
    if (!selectedFolder) {
      return treeNodes.map((n) => n.folder);
    }
    return visibleFolders
      .filter((f) => f.parent_id === selectedFolder.id)
      .sort((a, b) => a.name.localeCompare(b.name, "id-ID"));
  }, [selectedFolder, treeNodes, visibleFolders]);

  const selectedGrants = selectedFolder
    ? (explicitGrantsByFolder[selectedFolder.id] ?? [])
    : [];

  // Server actions
  const [feedback, setFeedback] =
    React.useState<FolderActionState>(INITIAL_ACTION_STATE);

  const [, createFolderSubmit, isCreatingFolder] = React.useActionState(
    async (prev: FolderActionState, formData: FormData) => {
      const result = await createFolderAction(prev, formData);
      setFeedback(result);
      if (result.status === "success") {
        setCreateParentId(undefined);
        if (result.folderId) {
          if (selectedFolderId) {
            setExpandedIds((s) => new Set(s).add(selectedFolderId));
          }
          setSelectedFolderId(result.folderId);
        }
      }
      return result;
    },
    INITIAL_ACTION_STATE
  );

  const [, updateFolderSubmit, isUpdatingFolder] = React.useActionState(
    async (prev: FolderActionState, formData: FormData) => {
      const result = await updateFolderAction(prev, formData);
      setFeedback(result);
      if (result.status === "success") {
        setEditingFolder(null);
      }
      return result;
    },
    INITIAL_ACTION_STATE
  );

  const [, archiveFolderSubmit, isArchiving] = React.useActionState(
    async (prev: FolderActionState, formData: FormData) => {
      const result = await toggleArchiveFolderAction(prev, formData);
      setFeedback(result);
      return result;
    },
    INITIAL_ACTION_STATE
  );

  const [, deleteFolderSubmit, isDeleting] = React.useActionState(
    async (prev: FolderActionState, formData: FormData) => {
      const result = await deleteFolderAction(prev, formData);
      setFeedback(result);
      if (result.status === "success") {
        setConfirmDeleteId(null);
        setSelectedFolderId(result.folderId ?? null);
      }
      return result;
    },
    INITIAL_ACTION_STATE
  );

  const [, upsertPermSubmit, isSavingPerm] = React.useActionState(
    async (prev: FolderActionState, formData: FormData) => {
      const result = await upsertFolderPermissionAction(prev, formData);
      setFeedback(result);
      return result;
    },
    INITIAL_ACTION_STATE
  );

  const [, deletePermSubmit, isDeletingPerm] = React.useActionState(
    async (prev: FolderActionState, formData: FormData) => {
      const result = await deleteFolderPermissionAction(prev, formData);
      setFeedback(result);
      return result;
    },
    INITIAL_ACTION_STATE
  );

  function toggleExpand(folderId: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) {
        next.delete(folderId);
      } else {
        next.add(folderId);
      }
      return next;
    });
  }

  function handleSelectFolder(folderId: string | null) {
    setSelectedFolderId(folderId);
    setConfirmDeleteId(null);
    setEditingFolder(null);
    if (folderId) {
      const trail = getVisibleBreadcrumbPath(folderId, visibleFoldersById);
      if (trail.length > 1) {
        setExpandedIds((prev) => {
          const next = new Set(prev);
          for (const item of trail.slice(0, -1)) {
            next.add(item.id);
          }
          return next;
        });
      }
    }
    const params = new URLSearchParams();
    if (folderId) {
      params.set("folderId", folderId);
    }
    navigateWithParams(params);
  }

  function handleDocumentPageChange(nextPage: number) {
    if (!selectedFolderId) return;
    const params = new URLSearchParams();
    params.set("folderId", selectedFolderId);
    if (docStatusFilter !== "active") {
      params.set("docStatus", docStatusFilter);
    }
    if (nextPage > 1) {
      params.set("page", String(nextPage));
    }
    navigateWithParams(params);
  }

  function handleDocumentStatusChange(
    nextStatus: "active" | "archived" | "upload_failed"
  ) {
    if (!selectedFolderId) return;
    const params = new URLSearchParams();
    params.set("folderId", selectedFolderId);
    if (nextStatus !== "active") {
      params.set("docStatus", nextStatus);
    }
    navigateWithParams(params);
  }

  function handleApplySearch(filters: {
    q: string;
    folder: string;
    cat: string;
    from: string;
    to: string;
    page?: number;
  }) {
    const params = new URLSearchParams();
    params.set("tab", "cari");
    if (filters.q.trim()) params.set("q", filters.q.trim());
    if (filters.folder) params.set("searchFolder", filters.folder);
    if (filters.cat) params.set("cat", filters.cat);
    if (filters.from) params.set("from", filters.from);
    if (filters.to) params.set("to", filters.to);
    if (filters.page && filters.page > 1) {
      params.set("page", String(filters.page));
    }
    navigateWithParams(params);
  }

  function handleManageToggle(checked: boolean) {
    setPermManage(checked);
    if (checked) {
      setPermView(true);
      setPermDownload(true);
      setPermUpload(true);
    }
  }

  return (
    <div className="space-y-6">
      {/* Mode switcher: Jelajah Folder vs Pencarian Dokumen */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Mode area dokumen"
          className="inline-flex rounded-lg border border-slate-200 bg-white p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={initialTab === "folder"}
            onClick={() => switchTab("folder")}
            className={cn(
              "inline-flex cursor-pointer items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
              initialTab === "folder"
                ? "bg-blue-600 text-white"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            )}
          >
            <FolderTree className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Jelajah Folder &amp; Dokumen</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={initialTab === "cari"}
            onClick={() => switchTab("cari")}
            className={cn(
              "inline-flex cursor-pointer items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
              initialTab === "cari"
                ? "bg-blue-600 text-white"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            )}
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Cari Dokumen</span>
          </button>
        </div>

        {isNavigating ? (
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            <span>Memuat data...</span>
          </div>
        ) : null}
      </div>

      {/* Global feedback banner */}
      {feedback.status !== "idle" && feedback.message ? (
        <div
          role={feedback.status === "error" ? "alert" : "status"}
          className={
            feedback.status === "error"
              ? "flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              : "flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
          }
        >
          <div className="flex items-center gap-2.5">
            {feedback.status === "error" ? (
              <AlertCircle
                className="h-4 w-4 shrink-0 text-red-600"
                aria-hidden="true"
              />
            ) : (
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-emerald-600"
                aria-hidden="true"
              />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(INITIAL_ACTION_STATE)}
            aria-label="Tutup notifikasi"
            className="cursor-pointer rounded p-1 hover:bg-black/5"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {initialTab === "cari" ? (
        <DocumentSearchPanel
          key={JSON.stringify(searchFilters)}
          documents={documentsResult.documents}
          totalCount={documentsResult.totalCount}
          page={documentsResult.page}
          totalPages={documentsResult.totalPages}
          error={documentsResult.error}
          folders={folders}
          categories={categories}
          effectivePermissionsByFolder={effectivePermissionsByFolder}
          isAdmin={isAdmin}
          initialFilters={searchFilters}
          onApplySearch={handleApplySearch}
          onOpenFolder={(folderId) => handleSelectFolder(folderId)}
          isNavigating={isNavigating}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left column: Tree & Filter */}
          <Card className="self-start lg:col-span-4">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2">
                  <FolderTree
                    className="h-4 w-4 text-blue-600"
                    aria-hidden="true"
                  />
                  <span>Struktur Folder</span>
                </CardTitle>
                {isAdmin ? (
                  <Button
                    size="sm"
                    onClick={() => {
                      setEditingFolder(null);
                      setCreateParentId(null);
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Folder Utama</span>
                  </Button>
                ) : null}
              </div>
              <CardDescription>
                Hanya folder yang diizinkan untuk akun Anda yang ditampilkan.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <Input
                  ref={searchInputRef}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama folder..."
                  className="pl-9"
                  aria-label="Cari nama folder"
                />
              </div>

              {canManageAny ? (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={showArchived}
                    onChange={(e) => setShowArchived(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                  <span>Tampilkan folder diarsipkan</span>
                </label>
              ) : null}

              <div className="border-t border-slate-100 pt-2">
                <button
                  type="button"
                  onClick={() => handleSelectFolder(null)}
                  className={cn(
                    "flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm font-medium transition-colors",
                    selectedFolderId === null
                      ? "bg-blue-50 text-blue-700"
                      : "text-slate-700 hover:bg-slate-100"
                  )}
                >
                  <Home className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Semua Folder Sekolah</span>
                  <span className="ml-auto text-xs text-slate-400">
                    {treeNodes.length}
                  </span>
                </button>

                {normalizedSearch ? (
                  <div className="mt-2 space-y-1">
                    {filteredFolders.length === 0 ? (
                      <p className="px-2.5 py-4 text-center text-xs text-slate-500">
                        Tidak ada folder yang cocok dengan &ldquo;{searchQuery}
                        &rdquo;.
                      </p>
                    ) : (
                      filteredFolders.map((folder) => (
                        <button
                          key={folder.id}
                          type="button"
                          onClick={() => handleSelectFolder(folder.id)}
                          className={cn(
                            "flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors",
                            selectedFolderId === folder.id
                              ? "bg-blue-50 font-medium text-blue-700"
                              : "text-slate-700 hover:bg-slate-100"
                          )}
                        >
                          <Folder
                            className="h-4 w-4 shrink-0 text-amber-500"
                            aria-hidden="true"
                          />
                          <span className="truncate">{folder.name}</span>
                          {folder.is_archived ? (
                            <Badge variant="neutral" className="ml-auto">
                              Arsip
                            </Badge>
                          ) : null}
                        </button>
                      ))
                    )}
                  </div>
                ) : treeNodes.length === 0 ? (
                  <p className="px-2.5 py-6 text-center text-xs text-slate-500">
                    {isAdmin
                      ? "Belum ada Folder Sekolah. Klik 'Folder Utama' untuk membuat."
                      : "Belum ada folder yang dibagikan untuk peran atau akun Anda."}
                  </p>
                ) : (
                  <ul className="mt-1 space-y-0.5" role="tree">
                    {treeNodes.map((node) => (
                      <TreeBranch
                        key={node.folder.id}
                        node={node}
                        depth={0}
                        selectedId={selectedFolderId}
                        expandedIds={expandedIds}
                        onToggleExpand={toggleExpand}
                        onSelect={handleSelectFolder}
                      />
                    ))}
                  </ul>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Right column: Breadcrumb, Details, Subfolders, Permissions */}
          <div className="space-y-6 lg:col-span-8">
            {/* Create folder panel */}
            {createParentId !== undefined ? (
              <Card className="border-blue-200">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <FolderPlus
                        className="h-4 w-4 text-blue-600"
                        aria-hidden="true"
                      />
                      <span>
                        {createParentId === null
                          ? "Buat Folder Utama Baru"
                          : "Buat Subfolder Baru"}
                      </span>
                    </CardTitle>
                    <CardDescription>
                      {createParentId === null
                        ? "Folder tingkat utama dikelola oleh Admin sekolah."
                        : `Di dalam folder "${
                            visibleFoldersById.get(createParentId)?.name ?? ""
                          }". Subfolder mewarisi izin induk secara otomatis.`}
                    </CardDescription>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCreateParentId(undefined)}
                    aria-label="Tutup form buat folder"
                    className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </CardHeader>
                <CardContent>
                  <form action={createFolderSubmit} className="space-y-4">
                    <input
                      type="hidden"
                      name="parentId"
                      value={createParentId ?? ""}
                    />

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="new-folder-name"
                          className="block text-sm font-medium text-slate-700"
                        >
                          Nama Folder
                        </label>
                        <Input
                          id="new-folder-name"
                          name="name"
                          placeholder="Contoh: Kurikulum 2026"
                          disabled={isCreatingFolder}
                          required
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="new-folder-category"
                          className="block text-sm font-medium text-slate-700"
                        >
                          Kategori Dokumen
                        </label>
                        <select
                          id="new-folder-category"
                          name="categoryId"
                          defaultValue=""
                          disabled={isCreatingFolder}
                          className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                        >
                          <option value="">Tanpa kategori</option>
                          {activeCategories.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="new-folder-desc"
                        className="block text-sm font-medium text-slate-700"
                      >
                        Deskripsi (Opsional)
                      </label>
                      <textarea
                        id="new-folder-desc"
                        name="description"
                        rows={2}
                        disabled={isCreatingFolder}
                        placeholder="Keterangan peruntukan folder ini"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      />
                    </div>

                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setCreateParentId(undefined)}
                      >
                        Batal
                      </Button>
                      <Button type="submit" disabled={isCreatingFolder}>
                        {isCreatingFolder ? (
                          <>
                            <Loader2
                              className="h-4 w-4 animate-spin"
                              aria-hidden="true"
                            />
                            <span>Menyimpan...</span>
                          </>
                        ) : (
                          <span>Simpan Folder</span>
                        )}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            ) : null}

            {/* Edit folder panel */}
            {editingFolder ? (
              <Card className="border-blue-200">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                  <div>
                    <CardTitle>Ubah Informasi Folder</CardTitle>
                    <CardDescription>{editingFolder.name}</CardDescription>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingFolder(null)}
                    aria-label="Tutup form ubah folder"
                    className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </CardHeader>
                <CardContent>
                  <form action={updateFolderSubmit} className="space-y-4">
                    <input
                      type="hidden"
                      name="folderId"
                      value={editingFolder.id}
                    />

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="edit-folder-name"
                          className="block text-sm font-medium text-slate-700"
                        >
                          Nama Folder
                        </label>
                        <Input
                          id="edit-folder-name"
                          name="name"
                          defaultValue={editingFolder.name}
                          disabled={isUpdatingFolder}
                          required
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="edit-folder-category"
                          className="block text-sm font-medium text-slate-700"
                        >
                          Kategori Dokumen
                        </label>
                        <select
                          id="edit-folder-category"
                          name="categoryId"
                          defaultValue={editingFolder.category_id ?? ""}
                          disabled={isUpdatingFolder}
                          className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                        >
                          <option value="">Tanpa kategori</option>
                          {categories.map((cat) => (
                            <option
                              key={cat.id}
                              value={cat.id}
                              disabled={
                                !cat.is_active &&
                                cat.id !== editingFolder.category_id
                              }
                            >
                              {cat.name}
                              {!cat.is_active ? " (Nonaktif)" : ""}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="edit-folder-desc"
                        className="block text-sm font-medium text-slate-700"
                      >
                        Deskripsi
                      </label>
                      <textarea
                        id="edit-folder-desc"
                        name="description"
                        rows={2}
                        defaultValue={editingFolder.description ?? ""}
                        disabled={isUpdatingFolder}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      />
                    </div>

                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setEditingFolder(null)}
                      >
                        Batal
                      </Button>
                      <Button type="submit" disabled={isUpdatingFolder}>
                        {isUpdatingFolder ? "Menyimpan..." : "Simpan Perubahan"}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            ) : null}

            {/* Breadcrumb & Selected Folder Header */}
            <Card>
              <CardHeader className="space-y-3">
                <nav
                  aria-label="Breadcrumb folder"
                  className="flex flex-wrap items-center gap-1 text-xs text-slate-500"
                >
                  <button
                    type="button"
                    onClick={() => handleSelectFolder(null)}
                    className="flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 hover:bg-slate-100 hover:text-slate-900"
                  >
                    <Home className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Folder Sekolah</span>
                  </button>
                  {breadcrumbTrail.map((item, idx) => (
                    <React.Fragment key={item.id}>
                      <ChevronRight
                        className="h-3.5 w-3.5 text-slate-400"
                        aria-hidden="true"
                      />
                      <button
                        type="button"
                        onClick={() => handleSelectFolder(item.id)}
                        className={cn(
                          "cursor-pointer rounded px-1.5 py-0.5",
                          idx === breadcrumbTrail.length - 1
                            ? "font-semibold text-slate-900"
                            : "hover:bg-slate-100 hover:text-slate-900"
                        )}
                      >
                        {item.name}
                      </button>
                    </React.Fragment>
                  ))}
                </nav>

                {selectedFolder ? (
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <FolderOpen
                          className="h-5 w-5 text-amber-500"
                          aria-hidden="true"
                        />
                        <h2 className="text-xl font-semibold text-slate-900">
                          {selectedFolder.name}
                        </h2>
                        {selectedFolder.category_id &&
                        categoriesById.has(selectedFolder.category_id) ? (
                          <Badge variant="info">
                            {
                              categoriesById.get(selectedFolder.category_id)!
                                .name
                            }
                          </Badge>
                        ) : null}
                        {selectedFolder.is_archived ? (
                          <Badge variant="warning">Diarsipkan</Badge>
                        ) : null}
                      </div>
                      {selectedFolder.description ? (
                        <p className="mt-1 text-sm text-slate-600">
                          {selectedFolder.description}
                        </p>
                      ) : null}
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="text-slate-500">Hak akses Anda:</span>
                        {selectedPermissions.can_view ? (
                          <Badge variant="neutral">Lihat</Badge>
                        ) : null}
                        {selectedPermissions.can_download ? (
                          <Badge variant="neutral">Unduh</Badge>
                        ) : null}
                        {selectedPermissions.can_upload ? (
                          <Badge variant="neutral">Unggah</Badge>
                        ) : null}
                        {selectedPermissions.can_manage || isAdmin ? (
                          <Badge variant="success">
                            {isAdmin ? "Kelola Penuh (Admin)" : "Kelola Folder"}
                          </Badge>
                        ) : null}
                      </div>
                    </div>

                    {canManageSelected ? (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          onClick={() => {
                            setEditingFolder(null);
                            setCreateParentId(selectedFolder.id);
                          }}
                        >
                          <FolderPlus
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          <span>Subfolder</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setCreateParentId(undefined);
                            setEditingFolder(selectedFolder);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Ubah</span>
                        </Button>

                        <form action={archiveFolderSubmit}>
                          <input
                            type="hidden"
                            name="folderId"
                            value={selectedFolder.id}
                          />
                          <input
                            type="hidden"
                            name="nextArchived"
                            value={
                              selectedFolder.is_archived ? "false" : "true"
                            }
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            type="submit"
                            disabled={isArchiving}
                          >
                            {selectedFolder.is_archived ? (
                              <>
                                <ArchiveRestore
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                <span>Pulihkan</span>
                              </>
                            ) : (
                              <>
                                <Archive
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                <span>Arsipkan</span>
                              </>
                            )}
                          </Button>
                        </form>

                        {(isAdmin || selectedFolder.parent_id !== null) && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setConfirmDeleteId(selectedFolder.id)
                            }
                            className="border-red-200 text-red-700 hover:bg-red-50"
                          >
                            <Trash2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Hapus</span>
                          </Button>
                        )}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                      <h2 className="text-xl font-semibold text-slate-900">
                        Folder Utama Sekolah
                      </h2>
                      <p className="mt-0.5 text-sm text-slate-500">
                        Pilih folder untuk melihat subfolder, isi dokumen, dan
                        hak aksesnya.
                      </p>
                    </div>
                    {isAdmin ? (
                      <div className="flex items-center gap-2">
                        <Link
                          href="/admin/categories"
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <FileText
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          <span>Kelola Kategori</span>
                        </Link>
                      </div>
                    ) : null}
                  </div>
                )}

                {confirmDeleteId &&
                selectedFolder &&
                confirmDeleteId === selectedFolder.id ? (
                  <div className="flex flex-col justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3.5 sm:flex-row sm:items-center">
                    <p className="text-xs text-red-800">
                      Yakin menghapus folder{" "}
                      <strong>{selectedFolder.name}</strong>? Folder hanya dapat
                      dihapus jika sudah kosong (tidak memiliki subfolder atau
                      dokumen).
                    </p>
                    <div className="flex shrink-0 gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Batal
                      </Button>
                      <form action={deleteFolderSubmit}>
                        <input
                          type="hidden"
                          name="folderId"
                          value={selectedFolder.id}
                        />
                        <Button
                          size="sm"
                          type="submit"
                          variant="danger"
                          disabled={isDeleting}
                        >
                          {isDeleting ? "Menghapus..." : "Ya, Hapus"}
                        </Button>
                      </form>
                    </div>
                  </div>
                ) : null}
              </CardHeader>

              <CardContent className="space-y-6">
                {/* Subfolders / Root folders list */}
                <div>
                  <h3 className="mb-3 text-xs font-semibold tracking-wider text-slate-500 uppercase">
                    {selectedFolder
                      ? `Subfolder (${currentChildren.length})`
                      : `Folder Tersedia (${currentChildren.length})`}
                  </h3>

                  {currentChildren.length === 0 ? (
                    <EmptyState
                      icon={selectedFolder ? Folder : FolderLock}
                      title={
                        selectedFolder
                          ? "Belum ada subfolder"
                          : "Belum ada folder yang dapat diakses"
                      }
                      description={
                        selectedFolder
                          ? canManageSelected
                            ? "Klik tombol 'Subfolder' di atas untuk menambahkan folder di dalam sini."
                            : "Belum ada subfolder di dalam folder ini."
                          : isAdmin
                            ? "Klik 'Folder Utama' di panel kiri untuk membuat struktur Folder Sekolah pertama."
                            : "Hubungi Admin sekolah apabila Anda memerlukan akses ke Folder Sekolah tertentu."
                      }
                    />
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {currentChildren.map((child) => {
                        const cat = child.category_id
                          ? categoriesById.get(child.category_id)
                          : null;
                        const childPerm =
                          permissionsMap.get(child.id) ??
                          EMPTY_FOLDER_PERMISSIONS;
                        return (
                          <button
                            key={child.id}
                            type="button"
                            onClick={() => handleSelectFolder(child.id)}
                            className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 bg-white p-3.5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/30"
                          >
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                              <Folder className="h-5 w-5" aria-hidden="true" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="truncate text-sm font-medium text-slate-900">
                                  {child.name}
                                </span>
                                {child.is_archived ? (
                                  <Badge variant="neutral">Arsip</Badge>
                                ) : null}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                {cat ? (
                                  <Badge variant="info">{cat.name}</Badge>
                                ) : null}
                                {childPerm.can_manage || isAdmin ? (
                                  <Badge variant="success">Kelola</Badge>
                                ) : childPerm.can_upload ? (
                                  <Badge variant="neutral">Unggah</Badge>
                                ) : null}
                              </div>
                              <p className="mt-1.5 text-[11px] text-slate-400">
                                Diperbarui{" "}
                                {formatTanggalIndonesia(child.updated_at)}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Documents inside selected folder */}
                {selectedFolder ? (
                  <DocumentPanel
                    folder={selectedFolder}
                    permissions={selectedPermissions}
                    isAdmin={isAdmin}
                    documents={documentsResult.documents}
                    documentsTotalCount={documentsResult.totalCount}
                    documentsPage={documentsResult.page}
                    documentsTotalPages={documentsResult.totalPages}
                    documentsError={documentsResult.error}
                    allFolders={folders}
                    effectivePermissionsByFolder={effectivePermissionsByFolder}
                    maxSizeBytes={maxSizeBytes}
                    driveConnected={driveConnected}
                    onFeedback={setFeedback}
                    onPageChange={handleDocumentPageChange}
                    onStatusFilterChange={handleDocumentStatusChange}
                    currentStatusFilter={docStatusFilter}
                    isNavigating={isNavigating}
                  />
                ) : null}
              </CardContent>
            </Card>

            {/* Permission Assignment Card (only when user can manage selected folder) */}
            {selectedFolder && canManageSelected ? (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Shield
                      className="h-4 w-4 text-blue-600"
                      aria-hidden="true"
                    />
                    <span>Hak Akses &amp; Delegasi Folder</span>
                  </CardTitle>
                  <CardDescription>
                    Atur akses berdasarkan role atau delegasikan ke pengguna
                    tertentu. Subfolder mewarisi izin dari induknya secara
                    otomatis kecuali diatur khusus di folder ini.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  {/* Existing explicit grants */}
                  <div>
                    <h4 className="mb-2.5 text-xs font-semibold tracking-wider text-slate-500 uppercase">
                      Aturan Eksplisit pada Folder Ini ({selectedGrants.length})
                    </h4>
                    {selectedGrants.length === 0 ? (
                      <p className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-600">
                        {selectedFolder.parent_id
                          ? "Belum ada aturan khusus di folder ini. Izin mengikuti pewarisan dari folder induknya."
                          : "Belum ada aturan akses. Saat ini hanya Admin yang dapat melihat folder utama ini."}
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                        {selectedGrants.map((grant) => {
                          const targetUser = grant.principal_user_id
                            ? usersById.get(grant.principal_user_id)
                            : null;
                          const isDenyOverride =
                            !grant.can_view &&
                            !grant.can_download &&
                            !grant.can_upload &&
                            !grant.can_manage;

                          return (
                            <div
                              key={grant.id}
                              className="flex flex-col justify-between gap-3 px-4 py-3 sm:flex-row sm:items-center"
                            >
                              <div>
                                <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                                  {grant.principal_type === "role" ? (
                                    <>
                                      <Users
                                        className="h-4 w-4 text-slate-500"
                                        aria-hidden="true"
                                      />
                                      <span>
                                        Role:{" "}
                                        {grant.principal_role
                                          ? ROLE_LABELS[grant.principal_role]
                                          : "-"}
                                      </span>
                                    </>
                                  ) : (
                                    <>
                                      <UserCheck
                                        className="h-4 w-4 text-blue-600"
                                        aria-hidden="true"
                                      />
                                      <span>
                                        {targetUser
                                          ? `${targetUser.full_name} (${ROLE_LABELS[targetUser.role]})`
                                          : "Pengguna Terdelegasi"}
                                      </span>
                                    </>
                                  )}
                                </div>
                                <div className="mt-1.5 flex flex-wrap gap-1.5">
                                  {isDenyOverride ? (
                                    <Badge variant="danger">
                                      Dibatasi (Tidak Bisa Akses)
                                    </Badge>
                                  ) : (
                                    <>
                                      {grant.can_view ? (
                                        <Badge variant="neutral">Lihat</Badge>
                                      ) : null}
                                      {grant.can_download ? (
                                        <Badge variant="neutral">Unduh</Badge>
                                      ) : null}
                                      {grant.can_upload ? (
                                        <Badge variant="neutral">Unggah</Badge>
                                      ) : null}
                                      {grant.can_manage ? (
                                        <Badge variant="success">
                                          Kelola Folder
                                        </Badge>
                                      ) : null}
                                    </>
                                  )}
                                </div>
                              </div>

                              <form action={deletePermSubmit}>
                                <input
                                  type="hidden"
                                  name="permissionId"
                                  value={grant.id}
                                />
                                <input
                                  type="hidden"
                                  name="folderId"
                                  value={selectedFolder.id}
                                />
                                <Button
                                  type="submit"
                                  size="sm"
                                  variant="outline"
                                  disabled={isDeletingPerm}
                                  className="border-red-200 text-red-700 hover:bg-red-50"
                                >
                                  <Trash2
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>Hapus</span>
                                </Button>
                              </form>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Add / Update Permission Form */}
                  <form
                    action={upsertPermSubmit}
                    className="space-y-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4"
                  >
                    <input
                      type="hidden"
                      name="folderId"
                      value={selectedFolder.id}
                    />

                    <h4 className="text-sm font-medium text-slate-900">
                      Tambah atau Perbarui Hak Akses
                    </h4>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="perm-principal-type"
                          className="block text-xs font-medium text-slate-700"
                        >
                          Jenis Penerima
                        </label>
                        <select
                          id="perm-principal-type"
                          name="principalType"
                          value={principalType}
                          onChange={(e) =>
                            setPrincipalType(e.target.value as PrincipalType)
                          }
                          disabled={isSavingPerm}
                          className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                        >
                          <option value="role">Berdasarkan Role</option>
                          <option value="user">Pengguna Spesifik</option>
                        </select>
                      </div>

                      {principalType === "role" ? (
                        <div className="space-y-1.5">
                          <label
                            htmlFor="perm-principal-role"
                            className="block text-xs font-medium text-slate-700"
                          >
                            Pilih Role
                          </label>
                          <select
                            id="perm-principal-role"
                            name="principalRole"
                            defaultValue="guru"
                            disabled={isSavingPerm}
                            className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                          >
                            {APP_ROLES.filter((r) => r !== "admin").map(
                              (role) => (
                                <option key={role} value={role}>
                                  {ROLE_LABELS[role]}
                                </option>
                              )
                            )}
                          </select>
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <label
                            htmlFor="perm-principal-user"
                            className="block text-xs font-medium text-slate-700"
                          >
                            Pilih Pengguna Aktif
                          </label>
                          <select
                            id="perm-principal-user"
                            name="principalUserId"
                            defaultValue=""
                            disabled={isSavingPerm}
                            required
                            className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                          >
                            <option value="" disabled>
                              -- Pilih pengguna --
                            </option>
                            {assignableUsers
                              .filter((u) => u.role !== "admin")
                              .map((user) => (
                                <option key={user.id} value={user.id}>
                                  {user.full_name} ({ROLE_LABELS[user.role]})
                                </option>
                              ))}
                          </select>
                        </div>
                      )}
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          name="canView"
                          checked={permView}
                          onChange={(e) => setPermView(e.target.checked)}
                          disabled={permManage || isSavingPerm}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600"
                        />
                        <span>
                          <strong>Lihat</strong> (tampil di daftar folder)
                        </span>
                      </label>

                      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          name="canDownload"
                          checked={permDownload}
                          onChange={(e) => setPermDownload(e.target.checked)}
                          disabled={permManage || isSavingPerm}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600"
                        />
                        <span>
                          <strong>Unduh</strong> (unduh berkas di folder)
                        </span>
                      </label>

                      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          name="canUpload"
                          checked={permUpload}
                          onChange={(e) => setPermUpload(e.target.checked)}
                          disabled={permManage || isSavingPerm}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600"
                        />
                        <span>
                          <strong>Unggah</strong> (unggah berkas ke folder)
                        </span>
                      </label>

                      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-blue-200 bg-blue-50/50 px-3 py-2 text-xs text-blue-900">
                        <input
                          type="checkbox"
                          name="canManage"
                          checked={permManage}
                          onChange={(e) => handleManageToggle(e.target.checked)}
                          disabled={isSavingPerm}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600"
                        />
                        <span>
                          <strong>Kelola</strong> (delegasi subfolder &amp;
                          izin)
                        </span>
                      </label>
                    </div>

                    {permManage ? (
                      <input type="hidden" name="canView" value="on" />
                    ) : null}
                    {permManage ? (
                      <input type="hidden" name="canDownload" value="on" />
                    ) : null}
                    {permManage ? (
                      <input type="hidden" name="canUpload" value="on" />
                    ) : null}

                    <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                      <p className="text-[11px] text-slate-500">
                        Tip: Kosongkan seluruh centang pada subfolder untuk
                        membatasi akses yang diwariskan dari induk.
                      </p>
                      <Button type="submit" size="sm" disabled={isSavingPerm}>
                        {isSavingPerm ? "Menyimpan..." : "Simpan Hak Akses"}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

function TreeBranch({
  node,
  depth,
  selectedId,
  expandedIds,
  onToggleExpand,
  onSelect,
}: {
  node: FolderTreeNode;
  depth: number;
  selectedId: string | null;
  expandedIds: Set<string>;
  onToggleExpand: (id: string) => void;
  onSelect: (id: string) => void;
}) {
  const hasChildren = node.children.length > 0;
  const isExpanded = expandedIds.has(node.folder.id);
  const isSelected = selectedId === node.folder.id;

  return (
    <li
      role="treeitem"
      aria-selected={isSelected}
      aria-expanded={hasChildren ? isExpanded : undefined}
    >
      <div
        className={cn(
          "flex items-center gap-1 rounded-lg py-1.5 pr-2 text-sm transition-colors",
          isSelected
            ? "bg-blue-50 font-medium text-blue-700"
            : "text-slate-700 hover:bg-slate-100"
        )}
        style={{ paddingLeft: `${depth * 14 + 6}px` }}
      >
        {hasChildren ? (
          <button
            type="button"
            onClick={() => onToggleExpand(node.folder.id)}
            aria-label={
              isExpanded
                ? `Tutup subfolder ${node.folder.name}`
                : `Buka subfolder ${node.folder.name}`
            }
            className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
          >
            {isExpanded ? (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        ) : (
          <span className="h-5 w-5 shrink-0" aria-hidden="true" />
        )}

        <button
          type="button"
          onClick={() => onSelect(node.folder.id)}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
        >
          {isSelected || isExpanded ? (
            <FolderOpen
              className="h-4 w-4 shrink-0 text-amber-500"
              aria-hidden="true"
            />
          ) : (
            <Folder
              className="h-4 w-4 shrink-0 text-amber-500"
              aria-hidden="true"
            />
          )}
          <span className="truncate">{node.folder.name}</span>
          {node.folder.is_archived ? (
            <Badge variant="neutral" className="ml-auto shrink-0">
              Arsip
            </Badge>
          ) : null}
        </button>
      </div>

      {hasChildren && isExpanded ? (
        <ul className="space-y-0.5" role="group">
          {node.children.map((child) => (
            <TreeBranch
              key={child.folder.id}
              node={child}
              depth={depth + 1}
              selectedId={selectedId}
              expandedIds={expandedIds}
              onToggleExpand={onToggleExpand}
              onSelect={onSelect}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}
