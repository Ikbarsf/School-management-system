import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { requireRole } from "@/lib/auth/session";
import {
  getDriveIntegrationSummary,
  getSchoolSettings,
} from "@/lib/google-drive/service";
import {
  listAssignableLetterArchiveFolders,
  listLetterTemplates,
  queryLettersArchive,
} from "@/lib/letters/queries";
import { STARTER_LETTER_TEMPLATES } from "@/lib/letters/starter-templates";
import { ROLE_LABELS } from "@/types/database";
import { SuratWorkspace } from "./surat-workspace";

export const metadata: Metadata = {
  title: "Persuratan TU",
};

interface SuratSearchParams {
  tab?: string;
  q?: string;
  tpl?: string;
  status?: string;
  from?: string;
  to?: string;
  page?: string;
}

export default async function SuratPage({
  searchParams,
}: {
  searchParams: Promise<SuratSearchParams>;
}) {
  const profile = await requireRole(["admin", "staff_tu", "kepala_sekolah"]);
  const params = await searchParams;

  const canCompose = profile.role === "admin" || profile.role === "staff_tu";

  const activeTab: "buat" | "arsip" | "template" = !canCompose
    ? "arsip"
    : params.tab === "arsip"
      ? "arsip"
      : params.tab === "template"
        ? "template"
        : "buat";

  const statusFilter: "all" | "draft" | "final" =
    params.status === "draft" && canCompose
      ? "draft"
      : params.status === "final"
        ? "final"
        : "all";

  const parsedPage = Number(params.page ?? "1");
  const currentPage =
    Number.isFinite(parsedPage) && parsedPage >= 1 ? Math.floor(parsedPage) : 1;

  const filters = {
    q: params.q?.trim() ?? "",
    templateId: params.tpl?.trim() ?? "",
    status: statusFilter,
    dateFrom: params.from?.trim() ?? "",
    dateTo: params.to?.trim() ?? "",
  };

  const [
    templatesRes,
    archiveRes,
    archiveFolders,
    schoolSettingsRes,
    driveSummaryRes,
  ] = await Promise.all([
    listLetterTemplates(profile),
    queryLettersArchive({
      q: filters.q,
      templateId: filters.templateId,
      status: filters.status,
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
      page: currentPage,
      pageSize: 15,
    }),
    listAssignableLetterArchiveFolders(profile),
    getSchoolSettings(),
    getDriveIntegrationSummary(),
  ]);

  const starterDefinitions = STARTER_LETTER_TEMPLATES.map((item) => ({
    code: item.code,
    name: item.name,
    description: item.description,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Persuratan Tata Usaha
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {profile.role === "kepala_sekolah"
              ? "Pengawasan arsip surat resmi yang diizinkan untuk peran Kepala Sekolah."
              : "Pembuatan surat resmi dari template DOCX, penomoran otomatis bebas duplikasi, dan arsip Google Drive."}
          </p>
        </div>
        <Badge variant="info" className="self-start sm:self-auto">
          {ROLE_LABELS[profile.role]}
        </Badge>
      </div>

      <SuratWorkspace
        role={profile.role}
        activeTab={activeTab}
        templates={templatesRes.templates}
        templatesError={templatesRes.error}
        archiveResult={archiveRes}
        archiveFolders={archiveFolders}
        schoolSettings={
          schoolSettingsRes.settings
            ? {
                school_name: schoolSettingsRes.settings.school_name,
                school_address: schoolSettingsRes.settings.school_address,
                school_phone: schoolSettingsRes.settings.school_phone,
              }
            : null
        }
        driveConnected={driveSummaryRes.summary.status === "connected"}
        starterDefinitions={starterDefinitions}
        filters={filters}
      />
    </div>
  );
}
