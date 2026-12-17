"use client";

import * as React from "react";
import { Download, Eye, FolderOpen, Search, X } from "lucide-react";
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
import { PREVIEWABLE_MIME_TYPES } from "@/lib/documents/config";
import type { DocumentListItem } from "@/lib/documents/queries";
import { formatTanggalWaktuIndonesia, formatUkuranFile } from "@/lib/utils";
import type {
  DocumentCategoryRecord,
  EffectiveFolderPermissions,
  FolderRecord,
} from "@/types/database";
import { DocumentIcon } from "./document-panel";

interface DocumentSearchPanelProps {
  documents: DocumentListItem[];
  totalCount: number;
  page: number;
  totalPages: number;
  error: string | null;
  folders: FolderRecord[];
  categories: DocumentCategoryRecord[];
  effectivePermissionsByFolder: Record<string, EffectiveFolderPermissions>;
  isAdmin: boolean;
  initialFilters: {
    q: string;
    folder: string;
    cat: string;
    from: string;
    to: string;
  };
  onApplySearch: (filters: {
    q: string;
    folder: string;
    cat: string;
    from: string;
    to: string;
    page?: number;
  }) => void;
  onOpenFolder: (folderId: string) => void;
  isNavigating: boolean;
}

export function DocumentSearchPanel({
  documents,
  totalCount,
  page,
  totalPages,
  error,
  folders,
  categories,
  effectivePermissionsByFolder,
  isAdmin,
  initialFilters,
  onApplySearch,
  onOpenFolder,
  isNavigating,
}: DocumentSearchPanelProps) {
  const [q, setQ] = React.useState(initialFilters.q);
  const [folder, setFolder] = React.useState(initialFilters.folder);
  const [cat, setCat] = React.useState(initialFilters.cat);
  const [from, setFrom] = React.useState(initialFilters.from);
  const [to, setTo] = React.useState(initialFilters.to);

  const foldersById = React.useMemo(
    () => new Map(folders.map((f) => [f.id, f])),
    [folders]
  );

  const categoriesById = React.useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onApplySearch({ q, folder, cat, from, to, page: 1 });
  }

  function handleReset() {
    setQ("");
    setFolder("");
    setCat("");
    setFrom("");
    setTo("");
    onApplySearch({ q: "", folder: "", cat: "", from: "", to: "", page: 1 });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Search className="h-4 w-4 text-blue-600" aria-hidden="true" />
          <span>Pencarian Dokumen Sekolah</span>
        </CardTitle>
        <CardDescription>
          Mencari dokumen aktif lintas folder yang Anda miliki izin lihatnya (
          {totalCount} hasil ditemukan).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <form
          onSubmit={handleSubmit}
          className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 lg:grid-cols-6"
        >
          <div className="space-y-1 sm:col-span-2">
            <label
              htmlFor="search-doc-q"
              className="block text-xs font-medium text-slate-700"
            >
              Nama Dokumen / File
            </label>
            <Input
              id="search-doc-q"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Ketik judul atau nama berkas..."
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="search-doc-folder"
              className="block text-xs font-medium text-slate-700"
            >
              Folder
            </label>
            <select
              id="search-doc-folder"
              value={folder}
              onChange={(e) => setFolder(e.target.value)}
              className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <option value="">Semua Folder</option>
              {folders
                .filter((f) => !f.is_archived)
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="search-doc-cat"
              className="block text-xs font-medium text-slate-700"
            >
              Kategori
            </label>
            <select
              id="search-doc-cat"
              value={cat}
              onChange={(e) => setCat(e.target.value)}
              className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <option value="">Semua Kategori</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="search-doc-from"
              className="block text-xs font-medium text-slate-700"
            >
              Dari Tanggal
            </label>
            <Input
              id="search-doc-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="text-xs"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="search-doc-to"
              className="block text-xs font-medium text-slate-700"
            >
              Sampai Tanggal
            </label>
            <Input
              id="search-doc-to"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 sm:col-span-2 lg:col-span-6">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleReset}
              disabled={isNavigating}
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset</span>
            </Button>
            <Button type="submit" size="sm" disabled={isNavigating}>
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isNavigating ? "Mencari..." : "Cari Dokumen"}</span>
            </Button>
          </div>
        </form>

        {error ? (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
          >
            {error}
          </div>
        ) : documents.length === 0 ? (
          <EmptyState
            icon={Search}
            title="Tidak ada dokumen yang cocok"
            description="Coba ubah kata kunci pencarian, pilihan folder, kategori, atau rentang tanggal."
          />
        ) : (
          <div className="space-y-2.5">
            {documents.map((doc) => {
              const docFolder = foldersById.get(doc.folder_id);
              const catObj = docFolder?.category_id
                ? categoriesById.get(docFolder.category_id)
                : null;
              const perms = effectivePermissionsByFolder[doc.folder_id];
              const canDownload =
                isAdmin || Boolean(perms?.can_download || perms?.can_manage);
              const isPreviewable = PREVIEWABLE_MIME_TYPES.has(doc.mime_type);

              return (
                <div
                  key={doc.id}
                  className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3.5 sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100">
                      <DocumentIcon extension={doc.file_extension} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium text-slate-900">
                          {doc.name}
                        </span>
                        <Badge variant="neutral">
                          {doc.file_extension.toUpperCase()}
                        </Badge>
                        {catObj ? (
                          <Badge variant="info">{catObj.name}</Badge>
                        ) : null}
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        Folder:{" "}
                        <button
                          type="button"
                          onClick={() => onOpenFolder(doc.folder_id)}
                          className="cursor-pointer font-medium text-blue-700 hover:underline"
                        >
                          {docFolder?.name ?? "Folder Sekolah"}
                        </button>{" "}
                        • {formatUkuranFile(doc.file_size_bytes)} •{" "}
                        {doc.uploader_name} •{" "}
                        {formatTanggalWaktuIndonesia(doc.created_at)}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onOpenFolder(doc.folder_id)}
                      className="h-8 px-2.5 text-xs"
                    >
                      <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Buka Folder</span>
                    </Button>

                    {canDownload ? (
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
                  </div>
                </div>
              );
            })}

            {totalPages > 1 ? (
              <div className="flex items-center justify-between pt-2 text-xs text-slate-600">
                <span>
                  Halaman {page} dari {totalPages} ({totalCount} dokumen)
                </span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page <= 1 || isNavigating}
                    onClick={() =>
                      onApplySearch({
                        q,
                        folder,
                        cat,
                        from,
                        to,
                        page: page - 1,
                      })
                    }
                  >
                    Sebelumnya
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page >= totalPages || isNavigating}
                    onClick={() =>
                      onApplySearch({
                        q,
                        folder,
                        cat,
                        from,
                        to,
                        page: page + 1,
                      })
                    }
                  >
                    Berikutnya
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
