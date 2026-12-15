"use client";

import * as React from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Pencil,
  UserPlus,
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
import { formatTanggalIndonesia } from "@/lib/utils";
import { APP_ROLES, ROLE_LABELS, type ProfileRecord } from "@/types/database";
import {
  createUserAction,
  updateUserAction,
  type UserMutationState,
} from "./actions";

interface UserManagementProps {
  users: ProfileRecord[];
  currentAdminId: string;
}

const INITIAL_STATE: UserMutationState = {
  status: "idle",
  message: null,
};

export function UserManagement({ users, currentAdminId }: UserManagementProps) {
  const createFormRef = React.useRef<HTMLFormElement>(null);
  const [editingUser, setEditingUser] = React.useState<ProfileRecord | null>(
    null
  );

  const [createState, createAction, isCreating] = React.useActionState(
    async (prevState: UserMutationState, formData: FormData) => {
      const result = await createUserAction(prevState, formData);
      if (result.status === "success") {
        createFormRef.current?.reset();
      }
      return result;
    },
    INITIAL_STATE
  );
  const [updateState, updateAction, isUpdating] = React.useActionState(
    async (prevState: UserMutationState, formData: FormData) => {
      const result = await updateUserAction(prevState, formData);
      if (result.status === "success") {
        setEditingUser(null);
      }
      return result;
    },
    INITIAL_STATE
  );

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {/* Form buat akun baru */}
      <Card className="lg:col-span-1 self-start">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-blue-600" aria-hidden="true" />
            <span>Tambah Akun Pengguna</span>
          </CardTitle>
          <CardDescription>
            Hanya Admin yang dapat membuat akun baru untuk guru, TU, maupun
            pimpinan.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form ref={createFormRef} action={createAction} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="create-fullName"
                className="block text-sm font-medium text-slate-700"
              >
                Nama Lengkap
              </label>
              <Input
                id="create-fullName"
                name="fullName"
                placeholder="Contoh: Budi Santoso, S.Pd"
                disabled={isCreating}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="create-email"
                className="block text-sm font-medium text-slate-700"
              >
                Alamat Email
              </label>
              <Input
                id="create-email"
                name="email"
                type="email"
                placeholder="budi@sekolah.sch.id"
                disabled={isCreating}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="create-password"
                className="block text-sm font-medium text-slate-700"
              >
                Kata Sandi Awal
              </label>
              <Input
                id="create-password"
                name="password"
                type="password"
                minLength={8}
                placeholder="Minimal 8 karakter"
                disabled={isCreating}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="create-role"
                className="block text-sm font-medium text-slate-700"
              >
                Role Pengguna
              </label>
              <select
                id="create-role"
                name="role"
                defaultValue="guru"
                disabled={isCreating}
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                {APP_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABELS[role]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="create-isActive"
                className="block text-sm font-medium text-slate-700"
              >
                Status Awal
              </label>
              <select
                id="create-isActive"
                name="isActive"
                defaultValue="true"
                disabled={isCreating}
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <option value="true">Aktif</option>
                <option value="false">Nonaktif</option>
              </select>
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
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  <span>Buat Akun</span>
                </>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Daftar pengguna */}
      <div className="space-y-6 lg:col-span-2">
        {editingUser ? (
          <Card className="border-blue-200">
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Ubah Profil &amp; Hak Akses</CardTitle>
                <CardDescription>{editingUser.email}</CardDescription>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                aria-label="Tutup form edit"
                className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </CardHeader>
            <CardContent>
              <form action={updateAction} className="grid gap-4 sm:grid-cols-3">
                <input type="hidden" name="userId" value={editingUser.id} />

                <div className="space-y-1.5 sm:col-span-3">
                  <label
                    htmlFor="edit-fullName"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Nama Lengkap
                  </label>
                  <Input
                    id="edit-fullName"
                    name="fullName"
                    defaultValue={editingUser.full_name}
                    disabled={isUpdating}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="edit-role"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Role
                  </label>
                  <select
                    id="edit-role"
                    name="role"
                    defaultValue={editingUser.role}
                    disabled={isUpdating}
                    className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    {APP_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {ROLE_LABELS[role]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="edit-isActive"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Status Akun
                  </label>
                  <select
                    id="edit-isActive"
                    name="isActive"
                    defaultValue={editingUser.is_active ? "true" : "false"}
                    disabled={isUpdating}
                    className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <option value="true">Aktif</option>
                    <option value="false">Nonaktif</option>
                  </select>
                </div>

                <div className="flex items-end gap-2">
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={isUpdating}
                  >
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
            <CardTitle>Daftar Akun Terdaftar ({users.length})</CardTitle>
            <CardDescription>
              Pengguna yang dinonaktifkan otomatis ditolak pada seluruh endpoint
              meskipun sesi lama masih tersimpan.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {users.length === 0 ? (
              <EmptyState
                icon={Users}
                title="Belum ada pengguna terdaftar"
                description="Gunakan form di sebelah kiri untuk menambahkan akun pengguna sekolah."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium uppercase tracking-wide text-slate-500">
                      <th className="py-3 pr-4">Pengguna</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Dibuat</th>
                      <th className="py-3 pl-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((user) => (
                      <tr key={user.id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 pr-4">
                          <div className="font-medium text-slate-900">
                            {user.full_name}
                            {user.id === currentAdminId ? (
                              <span className="ml-2 text-xs font-normal text-blue-600">
                                (Anda)
                              </span>
                            ) : null}
                          </div>
                          <div className="text-xs text-slate-500">
                            {user.email}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <Badge variant="info">{ROLE_LABELS[user.role]}</Badge>
                        </td>
                        <td className="px-4 py-3.5">
                          <Badge
                            variant={user.is_active ? "success" : "danger"}
                          >
                            {user.is_active ? "Aktif" : "Nonaktif"}
                          </Badge>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-500">
                          {formatTanggalIndonesia(user.created_at)}
                        </td>
                        <td className="py-3.5 pl-4 text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setEditingUser(user)}
                          >
                            <Pencil
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Ubah</span>
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
