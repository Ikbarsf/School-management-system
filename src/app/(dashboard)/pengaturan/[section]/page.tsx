import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { BarChart3, Settings, ShieldCheck } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/session";
import { getGoogleDriveEnvStatus } from "@/lib/google-drive/env";
import {
  countUnsyncedFolders,
  getDriveIntegrationSummary,
  getSchoolSettings,
} from "@/lib/google-drive/service";
import type { AppRole } from "@/types/database";
import { SystemSettingsPanel } from "../sistem/system-settings-panel";

export const metadata: Metadata = {
  title: "Pengaturan",
};

const SECTION_META: Record<
  "audit" | "sistem" | "laporan",
  {
    title: string;
    subtitle: string;
    phase: string;
    description: string;
    allowedRoles: readonly AppRole[];
    icon: typeof Settings;
  }
> = {
  audit: {
    title: "Audit Log",
    subtitle: "Catatan aktivitas penting sistem yang bersifat append-only.",
    phase: "Direncanakan: Fase 4",
    description:
      "Pencatatan riwayat akses dokumen, perubahan permission, dan integrasi akan diaktifkan pada Fase 4.",
    allowedRoles: ["admin", "staff_tu", "kepala_sekolah"],
    icon: ShieldCheck,
  },
  sistem: {
    title: "Pengaturan Sekolah & Integrasi Drive",
    subtitle: "Profil sekolah dan koneksi OAuth akun pusat Google Drive.",
    phase: "Fase 3 Aktif • Google Drive",
    description:
      "Kelola identitas sekolah dan sambungkan satu akun pusat Google Drive.",
    allowedRoles: ["admin"],
    icon: Settings,
  },
  laporan: {
    title: "Laporan Ringkasan Pengawasan",
    subtitle: "Ringkasan aktivitas dan dokumen untuk pemantauan pimpinan.",
    phase: "Direncanakan: Fase 4",
    description:
      "Laporan ringkasan sesuai folder yang diizinkan akan tersedia pada Fase 4.",
    allowedRoles: ["admin", "kepala_sekolah"],
    icon: BarChart3,
  },
};

export default async function PengaturanSectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<{ drive?: string }>;
}) {
  const { section } = await params;

  if (section === "pengguna") {
    redirect("/admin/users");
  }

  if (!(section in SECTION_META)) {
    notFound();
  }

  const meta = SECTION_META[section as keyof typeof SECTION_META];
  await requireRole(meta.allowedRoles);

  if (section === "sistem") {
    const [{ drive }, schoolRes, driveRes, unsyncedCount] = await Promise.all([
      searchParams,
      getSchoolSettings(),
      getDriveIntegrationSummary(),
      countUnsyncedFolders(),
    ]);
    const envStatus = getGoogleDriveEnvStatus();

    return (
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              {meta.title}
            </h1>
            <p className="mt-1 text-sm text-slate-500">{meta.subtitle}</p>
          </div>
          <Badge variant="info" className="self-start sm:self-auto">
            {meta.phase}
          </Badge>
        </div>

        <SystemSettingsPanel
          schoolSettings={schoolRes.settings}
          schoolSettingsError={schoolRes.error}
          driveSummary={driveRes.summary}
          driveSummaryError={driveRes.error}
          envStatus={envStatus}
          unsyncedFoldersCount={unsyncedCount}
          oauthFeedbackCode={drive}
        />
      </div>
    );
  }

  const Icon = meta.icon;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {meta.title}
          </h1>
          <p className="mt-1 text-sm text-slate-500">{meta.subtitle}</p>
        </div>
        <Badge variant="neutral">{meta.phase}</Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{meta.title}</CardTitle>
        </CardHeader>
        <CardContent>
          <EmptyState
            icon={Icon}
            title={`${meta.title} belum diaktifkan`}
            description={meta.description}
          />
        </CardContent>
      </Card>
    </div>
  );
}
