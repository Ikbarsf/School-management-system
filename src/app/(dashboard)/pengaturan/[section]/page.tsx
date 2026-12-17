import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { BarChart3, Settings, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { queryAuditLogs } from "@/lib/audit/service";
import { requireRole } from "@/lib/auth/session";
import { getSummaryReportData } from "@/lib/documents/queries";
import { getGoogleDriveEnvStatus } from "@/lib/google-drive/env";
import {
  countUnsyncedFolders,
  getDriveIntegrationSummary,
  getSchoolSettings,
} from "@/lib/google-drive/service";
import type { AppRole } from "@/types/database";
import { AuditLogView } from "../audit/audit-log-view";
import { SummaryReportView } from "../laporan/summary-report-view";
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
    allowedRoles: readonly AppRole[];
    icon: typeof Settings;
  }
> = {
  audit: {
    title: "Audit Log",
    subtitle: "Catatan aktivitas penting sistem yang bersifat append-only.",
    phase: "Fase 4 Aktif • Audit Log",
    allowedRoles: ["admin", "staff_tu", "kepala_sekolah"],
    icon: ShieldCheck,
  },
  sistem: {
    title: "Pengaturan Sekolah & Integrasi Drive",
    subtitle: "Profil sekolah dan koneksi OAuth akun pusat Google Drive.",
    phase: "Fase 3 Aktif • Google Drive",
    allowedRoles: ["admin"],
    icon: Settings,
  },
  laporan: {
    title: "Laporan Ringkasan Pengawasan",
    subtitle: "Ringkasan aktivitas dan dokumen untuk pemantauan pimpinan.",
    phase: "Fase 4 Aktif • Laporan",
    allowedRoles: ["admin", "kepala_sekolah"],
    icon: BarChart3,
  },
};

export default async function PengaturanSectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<{
    drive?: string;
    action?: string;
    entity?: string;
    from?: string;
    to?: string;
    page?: string;
  }>;
}) {
  const { section } = await params;

  if (section === "pengguna") {
    redirect("/admin/users");
  }

  if (!(section in SECTION_META)) {
    notFound();
  }

  const meta = SECTION_META[section as keyof typeof SECTION_META];
  const profile = await requireRole(meta.allowedRoles);
  const query = await searchParams;

  if (section === "sistem") {
    const [schoolRes, driveRes, unsyncedCount] = await Promise.all([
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
          oauthFeedbackCode={query.drive}
        />
      </div>
    );
  }

  if (section === "audit") {
    const parsedPage = Number(query.page ?? "1");
    const page =
      Number.isFinite(parsedPage) && parsedPage >= 1
        ? Math.floor(parsedPage)
        : 1;

    const filters = {
      action: query.action ?? "",
      entityType: query.entity ?? "",
      dateFrom: query.from ?? "",
      dateTo: query.to ?? "",
    };

    const result = await queryAuditLogs({
      ...filters,
      page,
      pageSize: 20,
    });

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

        <AuditLogView result={result} filters={filters} />
      </div>
    );
  }

  const reportData = await getSummaryReportData(profile);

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

      <SummaryReportView data={reportData} isAdmin={profile.role === "admin"} />
    </div>
  );
}
