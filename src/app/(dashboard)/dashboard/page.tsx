import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Clock,
  FolderTree,
  HardDrive,
  MailCheck,
  ShieldCheck,
  Users,
} from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireActiveProfile } from "@/lib/auth/session";
import { getVisibleFoldersCount } from "@/lib/folders/queries";
import { getDriveIntegrationSummary } from "@/lib/google-drive/service";
import { ROLE_LABELS } from "@/types/database";

export const metadata: Metadata = {
  title: "Dashboard",
};

export default async function DashboardPage() {
  const profile = await requireActiveProfile();
  const isAdmin = profile.role === "admin";
  const [visibleFoldersCount, driveStatus] = await Promise.all([
    getVisibleFoldersCount(),
    isAdmin ? getDriveIntegrationSummary() : Promise.resolve(null),
  ]);
  const canAccessSurat =
    profile.role === "admin" ||
    profile.role === "staff_tu" ||
    profile.role === "kepala_sekolah";

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Selamat datang, {profile.full_name}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Ringkasan akses dokumen dan menu kerja untuk peran{" "}
            <span className="font-medium text-slate-700">
              {ROLE_LABELS[profile.role]}
            </span>
            .
          </p>
        </div>
        <Badge variant="success" className="self-start sm:self-auto">
          Akun Aktif • {ROLE_LABELS[profile.role]}
        </Badge>
      </div>

      {/* Summary metrics (tidak menampilkan angka global ke non-Admin) */}
      <section
        aria-label="Ringkasan area kerja"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <Card>
          <CardContent className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Folder Dapat Diakses
                </p>
                <p className="mt-2 text-2xl font-semibold text-slate-900">
                  {visibleFoldersCount}
                </p>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                <FolderTree className="h-4 w-4" aria-hidden="true" />
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              Total folder aktif yang diizinkan untuk akun Anda.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Dokumen Tersedia
                </p>
                <p className="mt-2 text-2xl font-semibold text-slate-900">0</p>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                <HardDrive className="h-4 w-4" aria-hidden="true" />
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              Unggah &amp; metadata dokumen aktif setelah Fase 3 dan Fase 4.
            </p>
          </CardContent>
        </Card>

        {canAccessSurat ? (
          <Card>
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Arsip Surat TU
                  </p>
                  <p className="mt-2 text-2xl font-semibold text-slate-900">
                    0
                  </p>
                </div>
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                  <MailCheck className="h-4 w-4" aria-hidden="true" />
                </div>
              </div>
              <p className="mt-3 text-xs text-slate-500">
                Template &amp; generator surat resmi hadir di Fase 5.
              </p>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Pencarian Dokumen
                  </p>
                  <p className="mt-2 text-base font-semibold text-slate-900">
                    Siap di Fase 4
                  </p>
                </div>
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                  <FolderTree className="h-4 w-4" aria-hidden="true" />
                </div>
              </div>
              <p className="mt-3 text-xs text-slate-500">
                Pencarian terbatas pada folder yang Anda miliki izin aksesnya.
              </p>
            </CardContent>
          </Card>
        )}

        {isAdmin ? (
          <Link href="/pengaturan/sistem" className="block">
            <Card className="transition-colors hover:border-blue-300">
              <CardContent className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      Integrasi Google Drive
                    </p>
                    <p
                      className={
                        driveStatus?.summary.status === "connected"
                          ? "mt-2 text-base font-semibold text-emerald-700"
                          : "mt-2 text-base font-semibold text-amber-700"
                      }
                    >
                      {driveStatus?.summary.status === "connected"
                        ? "Terhubung"
                        : driveStatus?.summary.status === "needs_reconnect"
                          ? "Perlu Hubungkan Ulang"
                          : "Belum Terhubung"}
                    </p>
                  </div>
                  <div
                    className={
                      driveStatus?.summary.status === "connected"
                        ? "flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600"
                        : "flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-600"
                    }
                  >
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  </div>
                </div>
                <p className="mt-3 truncate text-xs text-slate-500">
                  {driveStatus?.summary.status === "connected" &&
                  driveStatus.summary.connectedEmail
                    ? `Akun: ${driveStatus.summary.connectedEmail}`
                    : "Klik untuk menghubungkan akun pusat Google Drive."}
                </p>
              </CardContent>
            </Card>
          </Link>
        ) : (
          <Card>
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Status Keamanan
                  </p>
                  <p className="mt-2 text-base font-semibold text-emerald-700">
                    Sesi Terverifikasi
                  </p>
                </div>
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                </div>
              </div>
              <p className="mt-3 text-xs text-slate-500">
                Akses konten diverifikasi berdasarkan profil aktif &amp; izin
                folder.
              </p>
            </CardContent>
          </Card>
        )}
      </section>

      {/* Main content grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Dokumen Terbaru</CardTitle>
            <CardDescription>
              Hanya menampilkan berkas pada folder yang diizinkan untuk akun
              Anda.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <EmptyState
              icon={FolderTree}
              title="Belum ada dokumen yang dapat ditampilkan"
              description="Autentikasi dan profil berbasis role sudah aktif (Fase 1). Modul Folder Sekolah dan Manajemen Dokumen akan diaktifkan pada Fase 2 dan Fase 4."
            />
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Akses Cepat</CardTitle>
              <CardDescription>
                Shortcut menu sesuai peran {ROLE_LABELS[profile.role]}.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {isAdmin ? (
                <Link
                  href="/admin/users"
                  className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50/60 px-3.5 py-2.5 text-sm font-medium text-blue-800 transition-colors hover:bg-blue-50"
                >
                  <span className="flex items-center gap-2">
                    <Users className="h-4 w-4" aria-hidden="true" />
                    <span>Kelola Akun &amp; Role Pengguna</span>
                  </span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : null}

              <Link
                href="/dokumen"
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <span>Buka Dokumen Sekolah</span>
                <ArrowRight
                  className="h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
              </Link>

              {canAccessSurat ? (
                <Link
                  href="/surat"
                  className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <span>Persuratan Tata Usaha</span>
                  <ArrowRight
                    className="h-4 w-4 text-slate-400"
                    aria-hidden="true"
                  />
                </Link>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Status Fase</CardTitle>
              <CardDescription>
                Progres implementasi sistem sekolah.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <Clock
                  className="mt-0.5 h-4 w-4 shrink-0 text-slate-500"
                  aria-hidden="true"
                />
                <div className="text-xs text-slate-600">
                  <p className="font-medium text-slate-800">
                    Fase 3 — Integrasi Google Drive Aktif
                  </p>
                  <p className="mt-0.5">
                    Koneksi OAuth akun pusat Google Drive, enkripsi refresh
                    token, dan adapter penyimpanan telah siap.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
