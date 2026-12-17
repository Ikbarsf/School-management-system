"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderInput,
  Image as ImageIcon,
  Loader2,
  Pencil,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DOCUMENT_ACCEPT_ATTRIBUTE,
  PREVIEWABLE_MIME_TYPES,
  getAllowedFormatsDisplay,
} from "@/lib/documents/config";
import type { DocumentListItem } from "@/lib/documents/queries";
import { formatTanggalWaktuIndonesia, formatUkuranFile } from "@/lib/utils";
import type {
  EffectiveFolderPermissions,
  FolderRecord,
} from "@/types/database";
import {
  deleteDocumentAction,
  moveDocumentAction,
  renameDocumentAction,
  toggleArchiveDocumentAction,
  type FolderActionState,
} from "./actions";

interface DocumentPanelProps {
  folder: FolderRecord;
  permissions: EffectiveFolderPermissions;
  isAdmin: boolean;
  documents: DocumentListItem[];
  documentsTotalCount: number;
  documentsPage: number;
  documentsTotalPages: number;
  documentsError: string | null;
  allFolders: FolderRecord[];
  effectivePermissionsByFolder: Record<string, EffectiveFolderPermissions>;
  maxSizeBytes: number;
  driveConnected: boolean;
  onFeedback: (state: FolderActionState) => void;
  onPageChange: (nextPage: number) => void;
  onStatusFilterChange: (
    nextStatus: "active" | "archived" | "upload_failed"
  ) => void;
  currentStatusFilter: "active" | "archived" | "upload_failed";
  isNavigating: boolean;
}

export function DocumentPanel({
  folder,
  permissions,
  isAdmin,
  documents,
  documentsTotalCount,
  documentsPage,
  documentsTotalPages,
  documentsError,
  allFolders,
  effectivePermissionsByFolder,
  maxSizeBytes,
  driveConnected,
  onFeedback,
  onPageChange,
  onStatusFilterChange,
  currentStatusFilter,
  isNavigating,
}: DocumentPanelProps) {
  const router = useRouter();
  const canView = isAdmin || permissions.can_view || permissions.can_manage;
  const canDownload =
    isAdmin || permissions.can_download || permissions.can_manage;
  const canUpload =
    !folder.is_archived &&
    (isAdmin || permissions.can_upload || permissions.can_manage);
  const canManage = isAdmin || permissions.can_manage;

  // Upload state
  const [showUploadForm, setShowUploadForm] = React.useState(false);
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [displayName, setDisplayName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [isUploading, setIsUploading] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // Per-document inline edit/move/delete state
  const [renamingDoc, setRenamingDoc] = React.useState<DocumentListItem | null>(
    null
  );
  const [movingDoc, setMovingDoc] = React.useState<DocumentListItem | null>(
    null
  );
  const [confirmDeleteDocId, setConfirmDeleteDocId] = React.useState<
    string | null
  >(null);

  const [, submitRename, isRenaming] = React.useActionState(
    async (prev: FolderActionState, formData: FormData) => {
      const res = await renameDocumentAction(prev, formData);
      onFeedback(res);
      if (res.status === "success") {
        setRenamingDoc(null);
        router.refresh();
      }
      return res;
    },
    { status: "idle", message: null }
  );

  const [, submitMove, isMoving] = React.useActionState(
    async (prev: FolderActionState, formData: FormData) => {
      const res = await moveDocumentAction(prev, formData);
      onFeedback(res);
      if (res.status === "success") {
        setMovingDoc(null);
        router.refresh();
      }
      return res;
    },
    { status: "idle", message: null }
  );

  const [, submitArchive, isArchivingDoc] = React.useActionState(
    async (prev: FolderActionState, formData: FormData) => {
      const res = await toggleArchiveDocumentAction(prev, formData);
      onFeedback(res);
      if (res.status === "success") {
        router.refresh();
      }
      return res;
    },
    { status: "idle", message: null }
  );

  const [, submitDelete, isDeletingDoc] = React.useActionState(
    async (prev: FolderActionState, formData: FormData) => {
      const res = await deleteDocumentAction(prev, formData);
      onFeedback(res);
      if (res.status === "success") {
        setConfirmDeleteDocId(null);
        router.refresh();
      }
      return res;
    },
    { status: "idle", message: null }
  );

  // Target folder yang dapat dipilih saat memindahkan dokumen
  const movableTargetFolders = React.useMemo(() => {
    return allFolders.filter((target) => {
      if (target.id === folder.id || target.is_archived) return false;
      if (isAdmin) return true;
      return Boolean(effectivePermissionsByFolder[target.id]?.can_manage);
    });
  }, [allFolders, effectivePermissionsByFolder, folder.id, isAdmin]);

  async function handleUploadSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setUploadError(null);

    if (!selectedFile) {
      setUploadError("Pilih berkas yang akan diunggah terlebih dahulu.");
      return;
    }

    if (selectedFile.size > maxSizeBytes) {
      setUploadError(
        `Ukuran berkas melebihi batas maksimal ${formatUkuranFile(maxSizeBytes)}.`
      );
      return;
    }

    setIsUploading(true);
    try {
      const body = new FormData();
      body.set("folderId", folder.id);
      body.set("file", selectedFile);
      if (displayName.trim()) {
        body.set("name", displayName.trim());
      }
      if (description.trim()) {
        body.set("description", description.trim());
      }

      const res = await fetch("/api/documents/upload", {
        method: "POST",
        body,
      });

      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
      };

      if (!res.ok) {
        setUploadError(payload.error ?? "Gagal mengunggah dokumen ke server.");
        return;
      }

      setSelectedFile(null);
      setDisplayName("");
      setDescription("");
      setShowUploadForm(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      onFeedback({
        status: "success",
        message: payload.message ?? "Dokumen berhasil diunggah.",
      });
      router.refresh();
    } catch {
      setUploadError("Terjadi gangguan jaringan saat mengunggah berkas.");
    } finally {
      setIsUploading(false);
    }
  }

  return (
    <div className="space-y-4 border-t border-slate-100 pt-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
            Dokumen di Dalam Folder ({documentsTotalCount})
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Format diizinkan: {getAllowedFormatsDisplay()} • Maksimal{" "}
            {formatUkuranFile(maxSizeBytes)} per berkas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManage ? (
            <select
              aria-label="Filter status dokumen"
              value={currentStatusFilter}
              onChange={(e) =>
                onStatusFilterChange(
                  e.target.value as "active" | "archived" | "upload_failed"
                )
              }
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-700 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <option value="active">Dokumen Aktif</option>
              <option value="archived">Diarsipkan</option>
              {isAdmin ? (
                <option value="upload_failed">
                  Gagal Unggah (Rekonsiliasi)
                </option>
              ) : null}
            </select>
          ) : null}

          {canUpload ? (
            <Button
              size="sm"
              onClick={() => {
                setShowUploadForm((prev) => !prev);
                setUploadError(null);
              }}
              disabled={!driveConnected}
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Unggah Dokumen</span>
            </Button>
          ) : null}
        </div>
      </div>

      {!driveConnected && canUpload ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
            aria-hidden="true"
          />
          <span>
            Integrasi Google Drive belum terhubung atau perlu dihubungkan ulang
            oleh Admin sebelum dokumen baru dapat diunggah.
          </span>
        </div>
      ) : null}

      {/* Form Upload Dokumen */}
      {showUploadForm && canUpload ? (
        <form
          onSubmit={handleUploadSubmit}
          className="space-y-4 rounded-xl border border-blue-200 bg-blue-50/40 p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Unggah Dokumen Baru ke &ldquo;{folder.name}&rdquo;
              </p>
              <p className="text-xs text-slate-500">
                Berkas disimpan secara private di Google Drive sekolah.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowUploadForm(false)}
              aria-label="Tutup form unggah"
              className="cursor-pointer rounded p-1 text-slate-400 hover:bg-white hover:text-slate-700"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="doc-upload-file"
                className="block text-xs font-medium text-slate-700"
              >
                Pilih Berkas ({getAllowedFormatsDisplay()})
              </label>
              <input
                ref={fileInputRef}
                id="doc-upload-file"
                type="file"
                accept={DOCUMENT_ACCEPT_ATTRIBUTE}
                disabled={isUploading}
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  setSelectedFile(file);
                  setUploadError(null);
                  if (file && !displayName.trim()) {
                    setDisplayName(file.name.replace(/\.[^.]+$/, ""));
                  }
                }}
                className="block w-full cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700 file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-blue-50 file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-blue-700 hover:file:bg-blue-100"
                required
              />
              {selectedFile ? (
                <p className="text-[11px] text-slate-500">
                  Terpilih: {selectedFile.name} (
                  {formatUkuranFile(selectedFile.size)})
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="doc-upload-name"
                className="block text-xs font-medium text-slate-700"
              >
                Nama Dokumen di Aplikasi
              </label>
              <Input
                id="doc-upload-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Kosongkan untuk memakai nama file asli"
                disabled={isUploading}
                maxLength={180}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="doc-upload-desc"
              className="block text-xs font-medium text-slate-700"
            >
              Catatan / Deskripsi (Opsional)
            </label>
            <textarea
              id="doc-upload-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Contoh: SK pembagian tugas mengajar semester genap"
              disabled={isUploading}
              maxLength={500}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            />
          </div>

          {uploadError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                aria-hidden="true"
              />
              <span>{uploadError}</span>
            </div>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowUploadForm(false)}
              disabled={isUploading}
            >
              Batal
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isUploading || !driveConnected}
            >
              {isUploading ? (
                <>
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                  <span>Mengunggah...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Simpan &amp; Unggah</span>
                </>
              )}
            </Button>
          </div>
        </form>
      ) : null}

      {/* Form Rename Dokumen */}
      {renamingDoc ? (
        <form
          action={submitRename}
          className="space-y-3 rounded-xl border border-blue-200 bg-slate-50 p-4"
        >
          <input type="hidden" name="documentId" value={renamingDoc.id} />
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-slate-900">
              Ubah Nama Dokumen
            </p>
            <button
              type="button"
              onClick={() => setRenamingDoc(null)}
              aria-label="Tutup form ubah nama"
              className="cursor-pointer rounded p-1 text-slate-400 hover:bg-white hover:text-slate-700"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor="rename-doc-input"
                className="block text-xs font-medium text-slate-700"
              >
                Nama Dokumen
              </label>
              <Input
                id="rename-doc-input"
                name="name"
                defaultValue={renamingDoc.name}
                disabled={isRenaming}
                required
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="rename-doc-desc"
                className="block text-xs font-medium text-slate-700"
              >
                Deskripsi
              </label>
              <Input
                id="rename-doc-desc"
                name="description"
                defaultValue={renamingDoc.description ?? ""}
                disabled={isRenaming}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setRenamingDoc(null)}
            >
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={isRenaming}>
              {isRenaming ? "Menyimpan..." : "Simpan Nama"}
            </Button>
          </div>
        </form>
      ) : null}

      {/* Form Pindah Folder Dokumen */}
      {movingDoc ? (
        <form
          action={submitMove}
          className="space-y-3 rounded-xl border border-blue-200 bg-slate-50 p-4"
        >
          <input type="hidden" name="documentId" value={movingDoc.id} />
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-slate-900">
              Pindahkan &ldquo;{movingDoc.name}&rdquo;
            </p>
            <button
              type="button"
              onClick={() => setMovingDoc(null)}
              aria-label="Tutup form pindah dokumen"
              className="cursor-pointer rounded p-1 text-slate-400 hover:bg-white hover:text-slate-700"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          {movableTargetFolders.length === 0 ? (
            <p className="text-xs text-slate-600">
              Belum ada folder tujuan aktif lain yang Anda miliki izin
              kelolanya.
            </p>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1 space-y-1">
                <label
                  htmlFor="move-doc-target"
                  className="block text-xs font-medium text-slate-700"
                >
                  Pilih Folder Tujuan
                </label>
                <select
                  id="move-doc-target"
                  name="targetFolderId"
                  disabled={isMoving}
                  required
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  {movableTargetFolders.map((target) => (
                    <option key={target.id} value={target.id}>
                      {target.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setMovingDoc(null)}
                >
                  Batal
                </Button>
                <Button type="submit" size="sm" disabled={isMoving}>
                  {isMoving ? "Memindahkan..." : "Pindahkan"}
                </Button>
              </div>
            </div>
          )}
        </form>
      ) : null}

      {/* Daftar Dokumen */}
      {!canView ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-600">
          Akun Anda hanya memiliki izin unggah pada folder ini dan tidak
          memiliki izin melihat daftar dokumen di dalamnya.
        </div>
      ) : documentsError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
            aria-hidden="true"
          />
          <span>{documentsError}</span>
        </div>
      ) : documents.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={
            currentStatusFilter === "archived"
              ? "Tidak ada dokumen yang diarsipkan"
              : currentStatusFilter === "upload_failed"
                ? "Tidak ada catatan unggahan gagal"
                : "Belum ada dokumen di folder ini"
          }
          description={
            canUpload && currentStatusFilter === "active"
              ? "Klik tombol 'Unggah Dokumen' di atas untuk menambahkan dokumen baru."
              : "Dokumen yang sesuai filter akan tampil di sini."
          }
        />
      ) : (
        <div className="space-y-2.5">
          {documents.map((doc) => {
            const isPreviewable = PREVIEWABLE_MIME_TYPES.has(doc.mime_type);
            const isConfirmingDelete = confirmDeleteDocId === doc.id;

            return (
              <div
                key={doc.id}
                className="rounded-lg border border-slate-200 bg-white p-3.5 transition-colors hover:border-slate-300"
              >
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                      <DocumentIcon extension={doc.file_extension} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium text-slate-900">
                          {doc.name}
                        </span>
                        <Badge variant="neutral">
                          {doc.file_extension.toUpperCase()}
                        </Badge>
                        {doc.status === "archived" ? (
                          <Badge variant="warning">Diarsipkan</Badge>
                        ) : null}
                        {doc.status === "upload_failed" ? (
                          <Badge variant="danger">Gagal Unggah</Badge>
                        ) : null}
                      </div>
                      {doc.description ? (
                        <p className="mt-1 text-xs text-slate-600">
                          {doc.description}
                        </p>
                      ) : null}
                      {doc.status === "upload_failed" && doc.failure_reason ? (
                        <p className="mt-1 text-xs text-red-700">
                          {doc.failure_reason}
                        </p>
                      ) : null}
                      <p className="mt-1 text-[11px] text-slate-500">
                        {formatUkuranFile(doc.file_size_bytes)} • Diunggah oleh{" "}
                        {doc.uploader_name} •{" "}
                        {formatTanggalWaktuIndonesia(doc.created_at)}
                      </p>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {doc.status !== "upload_failed" && canDownload ? (
                      <>
                        {isPreviewable ? (
                          <a
                            href={`/api/documents/${doc.id}/download?mode=preview`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Pratinjau</span>
                          </a>
                        ) : null}
                        <a
                          href={`/api/documents/${doc.id}/download`}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                        >
                          <Download
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          <span>Unduh</span>
                        </a>
                      </>
                    ) : null}

                    {canManage && doc.status !== "upload_failed" ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setMovingDoc(null);
                            setRenamingDoc(doc);
                          }}
                          className="h-8 px-2.5 text-xs"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Nama</span>
                        </Button>

                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setRenamingDoc(null);
                            setMovingDoc(doc);
                          }}
                          className="h-8 px-2.5 text-xs"
                        >
                          <FolderInput
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          <span>Pindah</span>
                        </Button>

                        <form action={submitArchive}>
                          <input
                            type="hidden"
                            name="documentId"
                            value={doc.id}
                          />
                          <input
                            type="hidden"
                            name="nextStatus"
                            value={
                              doc.status === "archived" ? "active" : "archived"
                            }
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            type="submit"
                            disabled={isArchivingDoc}
                            className="h-8 px-2.5 text-xs"
                          >
                            {doc.status === "archived" ? (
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
                                <span>Arsip</span>
                              </>
                            )}
                          </Button>
                        </form>
                      </>
                    ) : null}

                    {canManage && doc.status !== "active" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setConfirmDeleteDocId(doc.id)}
                        className="h-8 border-red-200 px-2.5 text-xs text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Hapus</span>
                      </Button>
                    ) : null}
                  </div>
                </div>

                {isConfirmingDelete ? (
                  <div className="mt-3 flex flex-col justify-between gap-2 rounded-lg border border-red-200 bg-red-50 p-3 sm:flex-row sm:items-center">
                    <p className="text-xs text-red-800">
                      Yakin menghapus permanen <strong>{doc.name}</strong>?
                      Berkas di Google Drive juga akan dihapus.
                    </p>
                    <div className="flex shrink-0 gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setConfirmDeleteDocId(null)}
                      >
                        Batal
                      </Button>
                      <form action={submitDelete}>
                        <input type="hidden" name="documentId" value={doc.id} />
                        <Button
                          size="sm"
                          type="submit"
                          variant="danger"
                          disabled={isDeletingDoc}
                        >
                          {isDeletingDoc ? "Menghapus..." : "Ya, Hapus"}
                        </Button>
                      </form>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}

          {/* Pagination */}
          {documentsTotalPages > 1 ? (
            <div className="flex items-center justify-between pt-2 text-xs text-slate-600">
              <span>
                Halaman {documentsPage} dari {documentsTotalPages} (
                {documentsTotalCount} dokumen)
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={documentsPage <= 1 || isNavigating}
                  onClick={() => onPageChange(documentsPage - 1)}
                >
                  Sebelumnya
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={
                    documentsPage >= documentsTotalPages || isNavigating
                  }
                  onClick={() => onPageChange(documentsPage + 1)}
                >
                  Berikutnya
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

export function DocumentIcon({ extension }: { extension: string }) {
  const ext = extension.toLowerCase();
  if (ext === "xlsx") {
    return (
      <FileSpreadsheet
        className="h-4 w-4 text-emerald-600"
        aria-hidden="true"
      />
    );
  }
  if (ext === "jpg" || ext === "jpeg" || ext === "png") {
    return <ImageIcon className="h-4 w-4 text-blue-600" aria-hidden="true" />;
  }
  if (ext === "pdf") {
    return <FileText className="h-4 w-4 text-red-600" aria-hidden="true" />;
  }
  return <FileText className="h-4 w-4 text-blue-600" aria-hidden="true" />;
}
