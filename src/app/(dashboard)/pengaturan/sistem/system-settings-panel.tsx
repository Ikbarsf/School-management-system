"use client";

import * as React from "react";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  CloudOff,
  FolderSync,
  HardDrive,
  Link2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Unplug,
  XCircle,
} from "lucide-react";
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
import type { GoogleDriveEnvStatus } from "@/lib/google-drive/env";
import type { DriveIntegrationSummary } from "@/lib/google-drive/service";
import { formatTanggalIndonesia } from "@/lib/utils";
import type { SchoolSettingsRecord } from "@/types/database";
import {
  disconnectGoogleDriveAction,
  syncFoldersToDriveAction,
  testGoogleDriveConnectionAction,
  updateSchoolSettingsAction,
  type DriveTestActionState,
  type SystemActionState,
} from "./actions";

const INITIAL_STATE: SystemActionState = {
  status: "idle",
  message: null,
};

const INITIAL_TEST_STATE: DriveTestActionState = {
  status: "idle",
  message: null,
};

const OAUTH_BANNER_MESSAGES: Record<
  string,
  { variant: "success" | "error"; text: string }
> = {
  connected: {
    variant: "success",
    text: "Akun Google Drive pusat berhasil dihubungkan dan root folder aplikasi siap digunakan.",
  },
  cancelled: {
    variant: "error",
    text: "Otorisasi Google Drive dibatalkan oleh pengguna.",
  },
  invalid_state: {
    variant: "error",
    text: "Validasi keamanan state OAuth gagal atau kedaluwarsa. Silakan ulangi proses hubungkan Google Drive.",
  },
  missing_env: {
    variant: "error",
    text: "Variabel environment Google Drive di server belum lengkap.",
  },
  oauth_failed: {
    variant: "error",
    text: "Gagal menukar kode otorisasi Google Drive. Pastikan Redirect URI dan Test User di Google Auth Platform sudah sesuai.",
  },
};

interface SystemSettingsPanelProps {
  schoolSettings: SchoolSettingsRecord | null;
  schoolSettingsError: string | null;
  driveSummary: DriveIntegrationSummary;
  driveSummaryError: string | null;
  envStatus: GoogleDriveEnvStatus;
  unsyncedFoldersCount: number;
  oauthFeedbackCode?: string;
}

export function SystemSettingsPanel({
  schoolSettings,
  schoolSettingsError,
  driveSummary,
  driveSummaryError,
  envStatus,
  unsyncedFoldersCount,
  oauthFeedbackCode,
}: SystemSettingsPanelProps) {
  const [confirmDisconnect, setConfirmDisconnect] = React.useState(false);

  const [schoolState, schoolAction, isSavingSchool] = React.useActionState(
    updateSchoolSettingsAction,
    INITIAL_STATE
  );

  const [disconnectState, disconnectAction, isDisconnecting] =
    React.useActionState(async () => {
      const result = await disconnectGoogleDriveAction();
      if (result.status === "success") {
        setConfirmDisconnect(false);
      }
      return result;
    }, INITIAL_STATE);

  const [testState, runTestAction, isTesting] = React.useActionState(
    testGoogleDriveConnectionAction,
    INITIAL_TEST_STATE
  );

  const [syncState, runSyncAction, isSyncing] = React.useActionState(
    syncFoldersToDriveAction,
    INITIAL_STATE
  );

  const oauthBanner = oauthFeedbackCode
    ? OAUTH_BANNER_MESSAGES[oauthFeedbackCode]
    : undefined;

  const isConnected = driveSummary.status === "connected";
  const needsReconnect =
    driveSummary.status === "needs_reconnect" ||
    driveSummary.status === "error";

  return (
    <div className="space-y-6">
      {oauthBanner ? (
        <div
          role={oauthBanner.variant === "error" ? "alert" : "status"}
          className={
            oauthBanner.variant === "error"
              ? "flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
              : "flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
          }
        >
          {oauthBanner.variant === "error" ? (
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
          <span>{oauthBanner.text}</span>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* School Settings Card */}
        <Card className="self-start lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <span>Profil Sekolah</span>
            </CardTitle>
            <CardDescription>
              Identitas dasar sekolah untuk tampilan sistem dan header surat
              resmi.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {schoolSettingsError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
                  aria-hidden="true"
                />
                <span>{schoolSettingsError}</span>
              </div>
            ) : (
              <form action={schoolAction} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="school-name"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Nama Sekolah
                  </label>
                  <Input
                    id="school-name"
                    name="schoolName"
                    defaultValue={
                      schoolSettings?.school_name ?? "Sekolah Nusantara"
                    }
                    disabled={isSavingSchool}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="school-address"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Alamat Sekolah
                  </label>
                  <textarea
                    id="school-address"
                    name="schoolAddress"
                    rows={3}
                    defaultValue={schoolSettings?.school_address ?? ""}
                    disabled={isSavingSchool}
                    placeholder="Jl. Pendidikan No. 1, Kecamatan, Kota"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="school-phone"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Telepon (Opsional)
                  </label>
                  <Input
                    id="school-phone"
                    name="schoolPhone"
                    defaultValue={schoolSettings?.school_phone ?? ""}
                    placeholder="(021) 555-0123"
                    disabled={isSavingSchool}
                  />
                </div>

                {schoolState.status !== "idle" && schoolState.message ? (
                  <div
                    role={schoolState.status === "error" ? "alert" : "status"}
                    className={
                      schoolState.status === "error"
                        ? "flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
                        : "flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"
                    }
                  >
                    {schoolState.status === "error" ? (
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
                    <span>{schoolState.message}</span>
                  </div>
                ) : null}

                <Button
                  type="submit"
                  className="w-full"
                  disabled={isSavingSchool}
                >
                  {isSavingSchool ? (
                    <>
                      <Loader2
                        className="h-4 w-4 animate-spin"
                        aria-hidden="true"
                      />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <span>Simpan Profil Sekolah</span>
                  )}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        {/* Google Drive Integration Card */}
        <div className="space-y-6 lg:col-span-7">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2">
                  <HardDrive
                    className="h-4 w-4 text-blue-600"
                    aria-hidden="true"
                  />
                  <span>Integrasi Google Drive Pusat</span>
                </CardTitle>
                <Badge
                  variant={
                    isConnected
                      ? "success"
                      : needsReconnect
                        ? "warning"
                        : "neutral"
                  }
                >
                  {isConnected
                    ? "Terhubung"
                    : needsReconnect
                      ? "Perlu Hubungkan Ulang"
                      : "Belum Terhubung"}
                </Badge>
              </div>
              <CardDescription>
                Satu akun Google Drive digunakan sebagai penyimpanan backend
                private sekolah dengan scope minimum{" "}
                <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px]">
                  drive.file
                </code>
                .
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {driveSummaryError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
                    aria-hidden="true"
                  />
                  <span>{driveSummaryError}</span>
                </div>
              ) : null}

              {/* Env readiness */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">
                    Kesiapan Konfigurasi Server (.env.local)
                  </span>
                  <Badge
                    variant={envStatus.isConfigured ? "success" : "warning"}
                  >
                    {envStatus.isConfigured ? "Siap" : "Belum Lengkap"}
                  </Badge>
                </div>
                <div className="grid gap-1.5 text-xs sm:grid-cols-2">
                  <EnvCheckRow
                    label="GOOGLE_CLIENT_ID"
                    ready={envStatus.hasClientId}
                  />
                  <EnvCheckRow
                    label="GOOGLE_CLIENT_SECRET"
                    ready={envStatus.hasClientSecret}
                  />
                  <EnvCheckRow
                    label="GOOGLE_REDIRECT_URI"
                    ready={envStatus.hasRedirectUri}
                  />
                  <EnvCheckRow
                    label="GOOGLE_TOKEN_ENCRYPTION_KEY"
                    ready={envStatus.hasValidEncryptionKey}
                  />
                </div>
                {envStatus.redirectUriPreview ? (
                  <p className="mt-2.5 text-[11px] text-slate-500">
                    Redirect URI aktif:{" "}
                    <code className="rounded bg-white px-1.5 py-0.5 text-slate-700">
                      {envStatus.redirectUriPreview}
                    </code>
                  </p>
                ) : null}
              </div>

              {/* Connected account info */}
              <div className="space-y-2 rounded-lg border border-slate-200 p-4 text-xs">
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500">Akun Google Terhubung</span>
                  <span className="font-medium text-slate-900">
                    {driveSummary.connectedEmail ?? "-"}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500">Root Folder ID</span>
                  <span className="font-mono text-slate-800">
                    {driveSummary.rootFolderId ?? "-"}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500">Terhubung Sejak</span>
                  <span className="text-slate-700">
                    {driveSummary.connectedAt
                      ? formatTanggalIndonesia(driveSummary.connectedAt)
                      : "-"}
                  </span>
                </div>
              </div>

              {driveSummary.lastError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
                    aria-hidden="true"
                  />
                  <span>{driveSummary.lastError}</span>
                </div>
              ) : null}

              {disconnectState.status !== "idle" && disconnectState.message ? (
                <div
                  role={disconnectState.status === "error" ? "alert" : "status"}
                  className={
                    disconnectState.status === "error"
                      ? "flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
                      : "flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"
                  }
                >
                  <span>{disconnectState.message}</span>
                </div>
              ) : null}

              {/* Action buttons */}
              <div className="flex flex-wrap items-center gap-2.5">
                {envStatus.isConfigured && !driveSummaryError ? (
                  <a
                    href="/api/integrations/google-drive/connect"
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-700"
                  >
                    <Link2 className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {isConnected || needsReconnect
                        ? "Hubungkan Ulang Google Drive"
                        : "Hubungkan Google Drive"}
                    </span>
                  </a>
                ) : (
                  <Button disabled>
                    <CloudOff className="h-4 w-4" aria-hidden="true" />
                    <span>Hubungkan Google Drive</span>
                  </Button>
                )}

                {isConnected || needsReconnect ? (
                  confirmDisconnect ? (
                    <div className="flex items-center gap-2">
                      <form action={disconnectAction}>
                        <Button
                          type="submit"
                          variant="danger"
                          size="sm"
                          disabled={isDisconnecting}
                        >
                          {isDisconnecting
                            ? "Memutuskan..."
                            : "Ya, Putuskan Koneksi"}
                        </Button>
                      </form>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setConfirmDisconnect(false)}
                      >
                        Batal
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setConfirmDisconnect(true)}
                      className="border-red-200 text-red-700 hover:bg-red-50"
                    >
                      <Unplug className="h-4 w-4" aria-hidden="true" />
                      <span>Putuskan Koneksi</span>
                    </Button>
                  )
                ) : null}
              </div>

              <p className="text-[11px] text-slate-500">
                Refresh token dienkripsi dengan AES-256-GCM sebelum disimpan dan
                tidak pernah dikirim ke browser. Untuk aplikasi Google Auth
                berstatus Testing, otorisasi ulang mungkin diperlukan setiap 7
                hari.
              </p>
            </CardContent>
          </Card>

          {/* Adapter Test & Folder Sync Card */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck
                  className="h-4 w-4 text-blue-600"
                  aria-hidden="true"
                />
                <span>Uji Adapter &amp; Sinkronisasi Folder</span>
              </CardTitle>
              <CardDescription>
                Verifikasi alur buat subfolder, upload private, baca metadata,
                unduh via server, dan sinkronisasi struktur Folder Sekolah ke
                Drive.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <form action={runTestAction}>
                  <Button
                    type="submit"
                    variant="outline"
                    disabled={!isConnected || isTesting}
                  >
                    {isTesting ? (
                      <>
                        <Loader2
                          className="h-4 w-4 animate-spin"
                          aria-hidden="true"
                        />
                        <span>Menguji Drive...</span>
                      </>
                    ) : (
                      <>
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        <span>Uji Koneksi &amp; Storage Adapter</span>
                      </>
                    )}
                  </Button>
                </form>

                <form action={runSyncAction}>
                  <Button type="submit" disabled={!isConnected || isSyncing}>
                    {isSyncing ? (
                      <>
                        <Loader2
                          className="h-4 w-4 animate-spin"
                          aria-hidden="true"
                        />
                        <span>Menyinkronkan...</span>
                      </>
                    ) : (
                      <>
                        <FolderSync className="h-4 w-4" aria-hidden="true" />
                        <span>
                          Sinkronkan Folder Sekolah ({unsyncedFoldersCount}{" "}
                          belum tersinkron)
                        </span>
                      </>
                    )}
                  </Button>
                </form>
              </div>

              {syncState.status !== "idle" && syncState.message ? (
                <div
                  role={syncState.status === "error" ? "alert" : "status"}
                  className={
                    syncState.status === "error"
                      ? "flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
                      : "flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"
                  }
                >
                  <span>{syncState.message}</span>
                </div>
              ) : null}

              {testState.status !== "idle" ? (
                <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <div
                    role={testState.status === "error" ? "alert" : "status"}
                    className={
                      testState.status === "error"
                        ? "text-xs font-medium text-red-800"
                        : "text-xs font-medium text-emerald-800"
                    }
                  >
                    {testState.message}
                  </div>
                  {testState.testResult?.steps &&
                  testState.testResult.steps.length > 0 ? (
                    <ul className="space-y-2 border-t border-slate-200 pt-3">
                      {testState.testResult.steps.map((step, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2 text-xs text-slate-700"
                        >
                          {step.passed ? (
                            <CheckCircle2
                              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600"
                              aria-hidden="true"
                            />
                          ) : (
                            <XCircle
                              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600"
                              aria-hidden="true"
                            />
                          )}
                          <div>
                            <span className="font-medium text-slate-900">
                              {step.label}:
                            </span>{" "}
                            <span>{step.detail}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function EnvCheckRow({ label, ready }: { label: string; ready: boolean }) {
  return (
    <div className="flex items-center gap-2">
      {ready ? (
        <CheckCircle2
          className="h-3.5 w-3.5 shrink-0 text-emerald-600"
          aria-hidden="true"
        />
      ) : (
        <XCircle
          className="h-3.5 w-3.5 shrink-0 text-amber-600"
          aria-hidden="true"
        />
      )}
      <code className="text-[11px] text-slate-700">{label}</code>
    </div>
  );
}
