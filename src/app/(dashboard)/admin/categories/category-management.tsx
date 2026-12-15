"use client";

import * as React from "react";
import {
  AlertCircle,
  CheckCircle2,
  FolderKanban,
  Loader2,
  Pencil,
  Plus,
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
import { formatTanggalIndonesia } from "@/lib/utils";
import type { DocumentCategoryRecord } from "@/types/database";
import {
  createCategoryAction,
  updateCategoryAction,
  type CategoryMutationState,
} from "./actions";

const INITIAL_STATE: CategoryMutationState = {
  status: "idle",
  message: null,
};

export function CategoryManagement({
  categories,
}: {
  categories: DocumentCategoryRecord[];
}) {
  const createFormRef = React.useRef<HTMLFormElement>(null);
  const [editing, setEditing] = React.useState<DocumentCategoryRecord | null>(
    null
  );

  const [createState, createAction, isCreating] = React.useActionState(
    async (prev: CategoryMutationState, formData: FormData) => {
      const result = await createCategoryAction(prev, formData);
      if (result.status === "success") {
        createFormRef.current?.reset();
      }
      return result;
    },
    INITIAL_STATE
  );

  const [updateState, updateAction, isUpdating] = React.useActionState(
    async (prev: CategoryMutationState, formData: FormData) => {
      const result = await updateCategoryAction(prev, formData);
      if (result.status === "success") {
        setEditing(null);
      }
      return result;
    },
    INITIAL_STATE
  );

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="self-start lg:col-span-1">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-blue-600" aria-hidden="true" />
            <span>Tambah Kategori</span>
          </CardTitle>
          <CardDescription>
            Kategori membantu pengelompokan Folder Sekolah dan pencarian
            dokumen.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form ref={createFormRef} action={createAction} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="cat-name"
                className="block text-sm font-medium text-slate-700"
              >
                Nama Kategori
              </label>
              <Input
                id="cat-name"
                name="name"
                placeholder="Contoh: Sarana Prasarana"
                disabled={isCreating}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="cat-description"
                className="block text-sm font-medium text-slate-700"
              >
                Deskripsi (Opsional)
              </label>
              <textarea
                id="cat-description"
                name="description"
                rows={3}
                disabled={isCreating}
                placeholder="Penjelasan singkat penggunaan kategori ini"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              />
            </div>

            {createState.status !== "idle" && createState.message ? (
              <div
                role={createState.status === "error" ? "alert" : "status"}
                className={
                  createState.status === "error"
                    ? "flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
                    : "flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"
                }
              >
                {createState.status === "error" ? (
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                    aria-hidden="true"
                  />
                ) : (
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                    aria-hidden="true"
                  />
                )}
                <span>{createState.message}</span>
              </div>
            ) : null}

            <Button type="submit" className="w-full" disabled={isCreating}>
              {isCreating ? (
                <>
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  <span>Menyimpan...</span>
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Simpan Kategori</span>
                </>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-6 lg:col-span-2">
        {editing ? (
          <Card className="border-blue-200">
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Ubah Kategori</CardTitle>
                <CardDescription>{editing.name}</CardDescription>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                aria-label="Tutup form ubah kategori"
                className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </CardHeader>
            <CardContent>
              <form action={updateAction} className="space-y-4">
                <input type="hidden" name="categoryId" value={editing.id} />

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="edit-cat-name"
                      className="block text-sm font-medium text-slate-700"
                    >
                      Nama Kategori
                    </label>
                    <Input
                      id="edit-cat-name"
                      name="name"
                      defaultValue={editing.name}
                      disabled={isUpdating}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="edit-cat-status"
                      className="block text-sm font-medium text-slate-700"
                    >
                      Status
                    </label>
                    <select
                      id="edit-cat-status"
                      name="isActive"
                      defaultValue={editing.is_active ? "true" : "false"}
                      disabled={isUpdating}
                      className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      <option value="true">Aktif</option>
                      <option value="false">Nonaktif</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="edit-cat-description"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Deskripsi
                  </label>
                  <textarea
                    id="edit-cat-description"
                    name="description"
                    rows={2}
                    defaultValue={editing.description ?? ""}
                    disabled={isUpdating}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setEditing(null)}
                  >
                    Batal
                  </Button>
                  <Button type="submit" disabled={isUpdating}>
                    {isUpdating ? "Menyimpan..." : "Simpan Perubahan"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        ) : null}

        {updateState.status !== "idle" && updateState.message ? (
          <div
            role={updateState.status === "error" ? "alert" : "status"}
            className={
              updateState.status === "error"
                ? "flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800"
                : "flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-800"
            }
          >
            {updateState.status === "error" ? (
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                aria-hidden="true"
              />
            ) : (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                aria-hidden="true"
              />
            )}
            <span>{updateState.message}</span>
          </div>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle>Daftar Kategori ({categories.length})</CardTitle>
            <CardDescription>
              Kategori nonaktif tetap tersimpan untuk folder lama tetapi tidak
              muncul pada pilihan baru.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {categories.length === 0 ? (
              <EmptyState
                icon={FolderKanban}
                title="Belum ada kategori dokumen"
                description="Tambahkan kategori melalui form di samping kiri."
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {categories.map((cat) => (
                  <div
                    key={cat.id}
                    className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-slate-900">
                          {cat.name}
                        </span>
                        <Badge variant={cat.is_active ? "success" : "neutral"}>
                          {cat.is_active ? "Aktif" : "Nonaktif"}
                        </Badge>
                      </div>
                      {cat.description ? (
                        <p className="mt-0.5 text-xs text-slate-500">
                          {cat.description}
                        </p>
                      ) : null}
                      <p className="mt-1 text-[11px] text-slate-400">
                        Dibuat {formatTanggalIndonesia(cat.created_at)}
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setEditing(cat)}
                      className="self-start sm:self-auto"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Ubah</span>
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
