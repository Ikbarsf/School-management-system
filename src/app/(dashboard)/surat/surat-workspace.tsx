"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Download,
  Eye,
  FileCheck2,
  FilePlus2,
  FileText,
  FolderArchive,
  Layers,
  Loader2,
  PenLine,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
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
import {
  buildMergedLetterRenderData,
  formatLetterNumberFromPattern,
} from "@/lib/letters/formatters";
import { formatTanggalWaktuIndonesia, formatUkuranFile } from "@/lib/utils";
import type {
  AppRole,
  FolderRecord,
  LetterPlaceholderField,
  LetterTemplateRecord,
  SchoolSettingsRecord,
} from "@/types/database";
import {
  deleteLetterDraftAction,
  deleteLetterTemplateAction,
  saveLetterDraftAction,
  updateLetterTemplateAction,
} from "./actions";
import type {
  LetterArchivePageResult,
  LetterWithCreator,
} from "@/lib/letters/queries";

interface StarterPreviewItem {
  code: string;
  name: string;
  description: string;
}

interface SuratWorkspaceProps {
  role: AppRole;
  activeTab: "buat" | "arsip" | "template";
  templates: LetterTemplateRecord[];
  templatesError: string | null;
  archiveResult: LetterArchivePageResult;
  archiveFolders: Pick<
    FolderRecord,
    "id" | "name" | "parent_id" | "drive_folder_id"
  >[];
  schoolSettings: Pick<
    SchoolSettingsRecord,
    "school_name" | "school_address" | "school_phone"
  > | null;
  driveConnected: boolean;
  starterDefinitions: StarterPreviewItem[];
  filters: {
    q: string;
    templateId: string;
    status: "all" | "draft" | "final";
    dateFrom: string;
    dateTo: string;
  };
}

function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function buildArchivePageHref(
  filters: SuratWorkspaceProps["filters"],
  page: number
): string {
  const params = new URLSearchParams();
  params.set("tab", "arsip");
  if (filters.q) params.set("q", filters.q);
  if (filters.templateId) params.set("tpl", filters.templateId);
  if (filters.status && filters.status !== "all")
    params.set("status", filters.status);
  if (filters.dateFrom) params.set("from", filters.dateFrom);
  if (filters.dateTo) params.set("to", filters.dateTo);
  if (page > 1) params.set("page", String(page));
  return `/surat?${params.toString()}`;
}

export function SuratWorkspace({
  role,
  activeTab,
  templates,
  templatesError,
  archiveResult,
  archiveFolders,
  schoolSettings,
  driveConnected,
  starterDefinitions,
  filters,
}: SuratWorkspaceProps) {
  const router = useRouter();
  const isAdmin = role === "admin";
  const canCompose = role === "admin" || role === "staff_tu";
  const activeTemplates = useMemo(
    () => templates.filter((t) => t.is_active),
    [templates]
  );

  const [tab, setTab] = useState<"buat" | "arsip" | "template">(
    canCompose ? activeTab : "arsip"
  );
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  // State untuk form buat/edit surat
  const [editingLetterId, setEditingLetterId] = useState<string | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    activeTemplates[0]?.id ?? ""
  );
  const [letterDate, setLetterDate] = useState<string>(getTodayIsoDate);
  const [archiveFolderId, setArchiveFolderId] = useState<string>("");
  const [formData, setFormData] = useState<Record<string, string>>({});
  const [showPreviewModal, setShowPreviewModal] = useState<boolean>(false);
  const [submittingAction, setSubmittingAction] = useState<
    "draft" | "finalize" | null
  >(null);

  // State untuk upload template baru (Admin)
  const [tplName, setTplName] = useState("");
  const [tplCode, setTplCode] = useState("");
  const [tplDescription, setTplDescription] = useState("");
  const [tplPattern, setTplPattern] = useState(
    "{seq}/{code}/{roman_month}/{year}"
  );
  const [tplFile, setTplFile] = useState<File | null>(null);
  const [uploadingTemplate, setUploadingTemplate] = useState(false);
  const [installingStarters, setInstallingStarters] = useState(false);

  // State untuk editor metadata placeholder template (Admin)
  const [editingTemplate, setEditingTemplate] =
    useState<LetterTemplateRecord | null>(null);
  const [editTplName, setEditTplName] = useState("");
  const [editTplCode, setEditTplCode] = useState("");
  const [editTplDescription, setEditTplDescription] = useState("");
  const [editTplPattern, setEditTplPattern] = useState("");
  const [editTplActive, setEditTplActive] = useState(true);
  const [editTplFields, setEditTplFields] = useState<LetterPlaceholderField[]>(
    []
  );

  // State detail surat di arsip
  const [inspectingLetter, setInspectingLetter] =
    useState<LetterWithCreator | null>(null);

  const selectedTemplate = useMemo(
    () =>
      templates.find((t) => t.id === selectedTemplateId) ??
      activeTemplates[0] ??
      null,
    [templates, activeTemplates, selectedTemplateId]
  );

  const inputFields = useMemo(
    () =>
      (selectedTemplate?.placeholders ?? []).filter(
        (field) => field.source !== "system"
      ),
    [selectedTemplate]
  );

  const previewSampleNumber = useMemo(() => {
    if (!selectedTemplate) return "001/SURAT/XII/2026";
    return formatLetterNumberFromPattern({
      pattern: selectedTemplate.number_pattern,
      sequenceNumber: 1,
      templateCode: selectedTemplate.code,
      letterDate,
    });
  }, [selectedTemplate, letterDate]);

  const previewMergedData = useMemo(
    () =>
      buildMergedLetterRenderData({
        formData,
        schoolSettings,
        letterDate,
        letterNumber: `${previewSampleNumber} (Contoh Nomor Final)`,
      }),
    [formData, schoolSettings, letterDate, previewSampleNumber]
  );

  function switchTab(nextTab: "buat" | "arsip" | "template") {
    setFeedback(null);
    setTab(nextTab);
    const params = new URLSearchParams();
    params.set("tab", nextTab);
    router.replace(`/surat?${params.toString()}`, { scroll: false });
  }

  function resetComposer() {
    setEditingLetterId(null);
    setFormData({});
    setLetterDate(getTodayIsoDate());
    setArchiveFolderId("");
    setShowPreviewModal(false);
    if (activeTemplates[0]) {
      setSelectedTemplateId(activeTemplates[0].id);
    }
  }

  function handleLoadDraftToComposer(letter: LetterWithCreator) {
    setFeedback(null);
    setEditingLetterId(letter.id);
    setSelectedTemplateId(letter.template_id);
    setLetterDate(letter.letter_date);
    setArchiveFolderId(letter.archive_folder_id ?? "");
    setFormData({ ...letter.form_data });
    setTab("buat");
    router.replace("/surat?tab=buat", { scroll: false });
  }

  function handleSaveDraft() {
    if (!selectedTemplate) {
      setFeedback({
        type: "error",
        text: "Pilih template surat terlebih dahulu.",
      });
      return;
    }

    setFeedback(null);
    setSubmittingAction("draft");
    startTransition(async () => {
      const res = await saveLetterDraftAction({
        letterId: editingLetterId,
        templateId: selectedTemplate.id,
        letterDate,
        archiveFolderId: archiveFolderId || null,
        formData,
      });
      setSubmittingAction(null);

      if (res.status === "error") {
        setFeedback({
          type: "error",
          text: res.message ?? "Gagal menyimpan draft surat.",
        });
        return;
      }

      if (res.letterId) {
        setEditingLetterId(res.letterId);
      }
      setFeedback({
        type: "success",
        text: res.message ?? "Draft surat berhasil disimpan.",
      });
      router.refresh();
    });
  }

  async function handleFinalizeLetter() {
    if (!selectedTemplate) {
      setFeedback({
        type: "error",
        text: "Pilih template surat terlebih dahulu.",
      });
      return;
    }
    if (!driveConnected) {
      setFeedback({
        type: "error",
        text: "Google Drive belum terhubung. Minta Admin menghubungkan Google Drive di Pengaturan & Drive.",
      });
      return;
    }

    setFeedback(null);
    setSubmittingAction("finalize");
    try {
      const response = await fetch("/api/letters/finalize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          letterId: editingLetterId,
          templateId: selectedTemplate.id,
          letterDate,
          archiveFolderId: archiveFolderId || null,
          formData,
        }),
      });
      const data = (await response.json()) as {
        error?: string;
        message?: string;
        letterNumber?: string;
      };

      if (!response.ok) {
        setFeedback({
          type: "error",
          text: data.error ?? "Gagal memfinalisasi surat.",
        });
        return;
      }

      resetComposer();
      setFeedback({
        type: "success",
        text:
          data.message ??
          `Surat berhasil difinalisasi (${data.letterNumber ?? ""}).`,
      });
      setTab("arsip");
      router.push("/surat?tab=arsip");
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Terjadi gangguan jaringan saat memfinalisasi surat.",
      });
    } finally {
      setSubmittingAction(null);
    }
  }

  function handleDeleteDraft(letter: LetterWithCreator) {
    if (
      !window.confirm(
        `Hapus draft surat "${letter.template_name_snapshot}" untuk "${letter.recipient_name || "Tanpa penerima"}"?`
      )
    ) {
      return;
    }

    setFeedback(null);
    startTransition(async () => {
      const res = await deleteLetterDraftAction(letter.id);
      if (res.status === "error") {
        setFeedback({
          type: "error",
          text: res.message ?? "Gagal menghapus draft surat.",
        });
        return;
      }
      if (editingLetterId === letter.id) {
        resetComposer();
      }
      setFeedback({
        type: "success",
        text: res.message ?? "Draft surat dihapus.",
      });
      router.refresh();
    });
  }

  async function handleInstallStarterTemplates() {
    if (!driveConnected) {
      setFeedback({
        type: "error",
        text: "Hubungkan Google Drive terlebih dahulu di menu Pengaturan & Drive.",
      });
      return;
    }
    setFeedback(null);
    setInstallingStarters(true);
    try {
      const res = await fetch("/api/letters/templates/install-starters", {
        method: "POST",
      });
      const json = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error ?? "Gagal memasang template standar.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: json.message ?? "Template standar berhasil dipasang.",
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Gagal menghubungi server saat memasang template standar.",
      });
    } finally {
      setInstallingStarters(false);
    }
  }

  async function handleUploadTemplate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!tplFile) {
      setFeedback({
        type: "error",
        text: "Pilih berkas template .docx terlebih dahulu.",
      });
      return;
    }
    if (!driveConnected) {
      setFeedback({
        type: "error",
        text: "Hubungkan Google Drive terlebih dahulu di menu Pengaturan & Drive.",
      });
      return;
    }

    setFeedback(null);
    setUploadingTemplate(true);
    try {
      const payload = new FormData();
      payload.append("name", tplName);
      payload.append("code", tplCode.toUpperCase());
      payload.append("description", tplDescription);
      payload.append("numberPattern", tplPattern);
      payload.append("file", tplFile);

      const res = await fetch("/api/letters/templates", {
        method: "POST",
        body: payload,
      });
      const json = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error ?? "Gagal mengunggah template surat.",
        });
        return;
      }

      setTplName("");
      setTplCode("");
      setTplDescription("");
      setTplFile(null);
      setFeedback({
        type: "success",
        text: json.message ?? "Template surat berhasil diunggah.",
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Terjadi kesalahan jaringan saat mengunggah template.",
      });
    } finally {
      setUploadingTemplate(false);
    }
  }

  function openEditTemplate(tpl: LetterTemplateRecord) {
    setEditingTemplate(tpl);
    setEditTplName(tpl.name);
    setEditTplCode(tpl.code);
    setEditTplDescription(tpl.description ?? "");
    setEditTplPattern(tpl.number_pattern);
    setEditTplActive(tpl.is_active);
    setEditTplFields(tpl.placeholders.map((f) => ({ ...f })));
  }

  function handleSaveTemplateChanges() {
    if (!editingTemplate) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await updateLetterTemplateAction({
        id: editingTemplate.id,
        name: editTplName,
        code: editTplCode.toUpperCase(),
        description: editTplDescription,
        numberPattern: editTplPattern,
        isActive: editTplActive,
        placeholders: editTplFields,
      });
      if (res.status === "error") {
        setFeedback({
          type: "error",
          text: res.message ?? "Gagal menyimpan perubahan template.",
        });
        return;
      }
      setEditingTemplate(null);
      setFeedback({
        type: "success",
        text: res.message ?? "Template berhasil diperbarui.",
      });
      router.refresh();
    });
  }

  function handleDeleteTemplate(tpl: LetterTemplateRecord) {
    if (
      !window.confirm(
        `Hapus template "${tpl.name}" (${tpl.code})? Template yang sudah dipakai surat tidak dapat dihapus.`
      )
    ) {
      return;
    }
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteLetterTemplateAction(tpl.id);
      if (res.status === "error") {
        setFeedback({
          type: "error",
          text: res.message ?? "Gagal menghapus template.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: res.message ?? "Template berhasil dihapus.",
      });
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      {/* Peringatan jika Drive belum terhubung */}
      {!driveConnected ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Google Drive belum terhubung. Pembuatan template baru dan finalisasi
          surat ke Google Drive membutuhkan koneksi Google Drive aktif pada menu{" "}
          <span className="font-semibold">Pengaturan &amp; Drive</span>.
        </div>
      ) : null}

      {/* Feedback Banner */}
      {feedback ? (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : null}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-medium underline"
          >
            Tutup
          </button>
        </div>
      ) : null}

      {/* Tab navigasi */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        {canCompose ? (
          <button
            type="button"
            onClick={() => switchTab("buat")}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
              tab === "buat"
                ? "bg-blue-600 text-white"
                : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
            }`}
          >
            <FilePlus2 className="h-4 w-4" aria-hidden="true" />
            <span>{editingLetterId ? "Edit Draft Surat" : "Buat Surat"}</span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={() => switchTab("arsip")}
          className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
            tab === "arsip"
              ? "bg-blue-600 text-white"
              : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
          }`}
        >
          <FolderArchive className="h-4 w-4" aria-hidden="true" />
          <span>Arsip &amp; Draft Surat</span>
          <Badge variant={tab === "arsip" ? "neutral" : "info"}>
            {archiveResult.totalCount}
          </Badge>
        </button>

        {canCompose ? (
          <button
            type="button"
            onClick={() => switchTab("template")}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
              tab === "template"
                ? "bg-blue-600 text-white"
                : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
            }`}
          >
            <Layers className="h-4 w-4" aria-hidden="true" />
            <span>Template Surat</span>
            <Badge variant={tab === "template" ? "neutral" : "info"}>
              {templates.length}
            </Badge>
          </button>
        ) : null}
      </div>

      {/* TAB 1: BUAT SURAT */}
      {tab === "buat" && canCompose ? (
        templatesError ? (
          <ErrorState
            title="Gagal memuat daftar template surat"
            description={templatesError}
          />
        ) : activeTemplates.length === 0 ? (
          <Card>
            <CardContent className="p-6">
              <EmptyState
                icon={FileText}
                title="Belum ada template surat aktif"
                description={
                  isAdmin
                    ? "Pasang 4 template surat standar sekolah atau unggah template DOCX khusus pada tab Template Surat."
                    : "Belum ada template surat aktif yang tersedia. Minta Admin mengaktifkan atau mengunggah template DOCX terlebih dahulu."
                }
                action={
                  isAdmin ? (
                    <Button type="button" onClick={() => switchTab("template")}>
                      <Plus className="h-4 w-4" />
                      Kelola Template Surat
                    </Button>
                  ) : null
                }
              />
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Form pengisian surat */}
            <Card className="lg:col-span-7">
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <CardTitle>
                      {editingLetterId
                        ? "Lanjutkan Draft Surat"
                        : "Formulir Pembuatan Surat Resmi"}
                    </CardTitle>
                    <CardDescription>
                      Isi kolom sesuai placeholder pada template DOCX. Nomor
                      surat diterbitkan otomatis tanpa duplikasi saat
                      finalisasi.
                    </CardDescription>
                  </div>
                  {editingLetterId ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={resetComposer}
                    >
                      Buat Baru
                    </Button>
                  ) : null}
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="surat-template"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Pilih Template Surat
                    </label>
                    <select
                      id="surat-template"
                      value={selectedTemplate?.id ?? ""}
                      onChange={(e) => {
                        setSelectedTemplateId(e.target.value);
                      }}
                      className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      {activeTemplates.map((tpl) => (
                        <option key={tpl.id} value={tpl.id}>
                          [{tpl.code}] {tpl.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="surat-tanggal"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Tanggal Surat
                    </label>
                    <Input
                      id="surat-tanggal"
                      type="date"
                      value={letterDate}
                      onChange={(e) => setLetterDate(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="surat-folder"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Folder Arsip Dokumen Sekolah (Opsional)
                  </label>
                  <select
                    id="surat-folder"
                    value={archiveFolderId}
                    onChange={(e) => setArchiveFolderId(e.target.value)}
                    className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <option value="">
                      Otomatis (Folder Surat Keluar / Tata Usaha)
                    </option>
                    {archiveFolders.map((folder) => (
                      <option key={folder.id} value={folder.id}>
                        {folder.name}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-slate-500">
                    Hasil surat DOCX final akan diarsipkan secara private di
                    Google Drive pada subfolder tahun berjalan.
                  </p>
                </div>

                <div className="border-t border-slate-200 pt-4">
                  <h3 className="mb-3 text-sm font-semibold text-slate-900">
                    Isian Placeholder Template ({inputFields.length} kolom)
                  </h3>
                  {inputFields.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Template ini hanya menggunakan placeholder otomatis
                      sistem.
                    </p>
                  ) : (
                    <div className="space-y-3.5">
                      {inputFields.map((field) => {
                        const fieldId = `field-${field.key}`;
                        const value = formData[field.key] ?? "";
                        return (
                          <div key={field.key} className="space-y-1.5">
                            <label
                              htmlFor={fieldId}
                              className="flex items-center justify-between text-xs font-medium text-slate-700"
                            >
                              <span>
                                {field.label}
                                {field.required ? (
                                  <span className="ml-1 text-red-600">*</span>
                                ) : null}
                              </span>
                              <span className="font-mono text-[11px] font-normal text-slate-400">
                                {`{{${field.key}}}`}
                              </span>
                            </label>
                            {field.type === "textarea" ? (
                              <textarea
                                id={fieldId}
                                rows={3}
                                value={value}
                                placeholder={field.placeholder ?? ""}
                                onChange={(e) =>
                                  setFormData((prev) => ({
                                    ...prev,
                                    [field.key]: e.target.value,
                                  }))
                                }
                                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                              />
                            ) : (
                              <Input
                                id={fieldId}
                                type={field.type === "date" ? "date" : "text"}
                                value={value}
                                placeholder={field.placeholder ?? ""}
                                onChange={(e) =>
                                  setFormData((prev) => ({
                                    ...prev,
                                    [field.key]: e.target.value,
                                  }))
                                }
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-200 pt-4">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setShowPreviewModal(true)}
                  >
                    <Eye className="h-4 w-4" />
                    Preview Data Surat
                  </Button>

                  <Button
                    type="button"
                    variant="secondary"
                    disabled={isPending || submittingAction !== null}
                    onClick={handleSaveDraft}
                  >
                    {submittingAction === "draft" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    {editingLetterId ? "Perbarui Draft" : "Simpan Draft"}
                  </Button>

                  <Button
                    type="button"
                    disabled={
                      isPending || submittingAction !== null || !driveConnected
                    }
                    onClick={handleFinalizeLetter}
                  >
                    {submittingAction === "finalize" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <FileCheck2 className="h-4 w-4" />
                    )}
                    Finalisasi &amp; Generate DOCX
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Panel Preview Ringkas */}
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle>Pratinjau Data Surat</CardTitle>
                <CardDescription>
                  Ringkasan data yang akan dimasukkan ke template{" "}
                  <span className="font-medium text-slate-700">
                    {selectedTemplate?.name}
                  </span>
                  .
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
                  <div className="border-b border-slate-300 pb-2 text-center">
                    <p className="text-sm font-bold uppercase text-slate-900">
                      {previewMergedData.nama_sekolah}
                    </p>
                    <p className="mt-0.5 text-slate-600">
                      {previewMergedData.alamat_sekolah}
                    </p>
                    <p className="text-slate-600">
                      Telp: {previewMergedData.telepon_sekolah}
                    </p>
                  </div>
                  <div className="mt-3 space-y-1.5">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Estimasi Nomor:</span>
                      <span className="font-mono font-semibold text-blue-700">
                        {previewSampleNumber}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Tanggal Surat:</span>
                      <span className="font-medium text-slate-800">
                        {previewMergedData.kota_surat},{" "}
                        {previewMergedData.tanggal_surat}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Nilai Placeholder Terisi
                  </p>
                  <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                    {inputFields.map((field) => {
                      const val = previewMergedData[field.key];
                      return (
                        <div
                          key={field.key}
                          className="flex items-start justify-between gap-3 px-3 py-2 text-xs"
                        >
                          <span className="font-medium text-slate-600">
                            {field.label}
                          </span>
                          <span
                            className={`max-w-[60%] text-right break-words ${
                              val ? "text-slate-900" : "italic text-slate-400"
                            }`}
                          >
                            {val || "(Belum diisi)"}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <p className="text-xs text-slate-500">
                  Catatan: Konversi otomatis ke PDF belum diaktifkan agar tetap
                  kompatibel penuh dengan hosting serverless tanpa dependensi
                  LibreOffice. Hasil generate berupa berkas resmi{" "}
                  <span className="font-medium text-slate-700">.docx</span>.
                </p>
              </CardContent>
            </Card>
          </div>
        )
      ) : null}

      {/* TAB 2: ARSIP & DRAFT SURAT */}
      {tab === "arsip" ? (
        <Card>
          <CardHeader>
            <CardTitle>Arsip &amp; Draft Surat</CardTitle>
            <CardDescription>
              {role === "kepala_sekolah"
                ? "Menampilkan arsip surat resmi berstatus Final yang sesuai dengan hak akses Anda."
                : "Cari surat berdasarkan nomor surat, jenis template, nama penerima, rentang tanggal, atau status."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <form
              method="get"
              action="/surat"
              className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 lg:grid-cols-6"
            >
              <input type="hidden" name="tab" value="arsip" />
              <div className="space-y-1 lg:col-span-2">
                <label
                  htmlFor="arsip-q"
                  className="block text-xs font-medium text-slate-700"
                >
                  Nomor / Penerima / Perihal
                </label>
                <Input
                  id="arsip-q"
                  name="q"
                  defaultValue={filters.q}
                  placeholder="Cari nomor surat, nama siswa, perihal..."
                />
              </div>

              {canCompose ? (
                <div className="space-y-1">
                  <label
                    htmlFor="arsip-tpl"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Jenis Template
                  </label>
                  <select
                    id="arsip-tpl"
                    name="tpl"
                    defaultValue={filters.templateId}
                    className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <option value="">Semua Jenis</option>
                    {templates.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              {canCompose ? (
                <div className="space-y-1">
                  <label
                    htmlFor="arsip-status"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Status
                  </label>
                  <select
                    id="arsip-status"
                    name="status"
                    defaultValue={filters.status}
                    className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <option value="all">Semua Status</option>
                    <option value="final">Final</option>
                    <option value="draft">Draft</option>
                  </select>
                </div>
              ) : null}

              <div className="space-y-1">
                <label
                  htmlFor="arsip-from"
                  className="block text-xs font-medium text-slate-700"
                >
                  Dari Tanggal
                </label>
                <Input
                  id="arsip-from"
                  name="from"
                  type="date"
                  defaultValue={filters.dateFrom}
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="arsip-to"
                  className="block text-xs font-medium text-slate-700"
                >
                  Sampai Tanggal
                </label>
                <Input
                  id="arsip-to"
                  name="to"
                  type="date"
                  defaultValue={filters.dateTo}
                />
              </div>

              <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-6">
                <Button type="submit" size="sm">
                  <Search className="h-4 w-4" />
                  Terapkan Filter
                </Button>
                <a
                  href="/surat?tab=arsip"
                  className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Reset
                </a>
              </div>
            </form>

            {archiveResult.error ? (
              <ErrorState
                title="Gagal memuat arsip surat"
                description={archiveResult.error}
              />
            ) : archiveResult.letters.length === 0 ? (
              <EmptyState
                icon={FolderArchive}
                title="Belum ada surat pada kriteria ini"
                description={
                  canCompose
                    ? "Buat surat baru melalui tab Buat Surat atau ubah filter pencarian Anda."
                    : "Belum ada arsip surat final yang diizinkan untuk ditampilkan."
                }
              />
            ) : (
              <div className="space-y-4">
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Nomor Surat</th>
                        <th className="px-4 py-3 font-semibold">Jenis Surat</th>
                        <th className="px-4 py-3 font-semibold">
                          Penerima &amp; Perihal
                        </th>
                        <th className="px-4 py-3 font-semibold">Tanggal</th>
                        <th className="px-4 py-3 font-semibold">Pembuat</th>
                        <th className="px-4 py-3 font-semibold">Status</th>
                        <th className="px-4 py-3 text-right font-semibold">
                          Aksi
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {archiveResult.letters.map((letter) => (
                        <tr key={letter.id} className="hover:bg-slate-50/70">
                          <td className="whitespace-nowrap px-4 py-3 font-mono font-medium text-slate-900">
                            {letter.letter_number ?? (
                              <span className="font-sans italic text-slate-400">
                                Belum bernomor
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">
                              {letter.template_name_snapshot}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Kode: {letter.template_code_snapshot}
                              {letter.archive_folder_name
                                ? ` • ${letter.archive_folder_name}`
                                : ""}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">
                              {letter.recipient_name || "-"}
                            </p>
                            <p className="line-clamp-1 text-slate-500">
                              {letter.subject || "-"}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                            {letter.letter_date}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {letter.creator_name ?? "-"}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <Badge
                              variant={
                                letter.status === "final"
                                  ? "success"
                                  : "warning"
                              }
                            >
                              {letter.status === "final" ? "Final" : "Draft"}
                            </Badge>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setInspectingLetter(letter)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                Detail
                              </button>

                              {letter.status === "final" ? (
                                <a
                                  href={`/api/letters/${letter.id}/download`}
                                  className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                  DOCX
                                </a>
                              ) : canCompose ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleLoadDraftToComposer(letter)
                                    }
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                                  >
                                    <PenLine className="h-3.5 w-3.5" />
                                    Lanjutkan
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteDraft(letter)}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span>
                    Halaman {archiveResult.page} dari {archiveResult.totalPages}{" "}
                    ({archiveResult.totalCount} total surat)
                  </span>
                  <div className="flex items-center gap-2">
                    {archiveResult.page > 1 ? (
                      <a
                        href={buildArchivePageHref(
                          filters,
                          archiveResult.page - 1
                        )}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Sebelumnya
                      </a>
                    ) : null}
                    {archiveResult.page < archiveResult.totalPages ? (
                      <a
                        href={buildArchivePageHref(
                          filters,
                          archiveResult.page + 1
                        )}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Berikutnya
                      </a>
                    ) : null}
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

      {/* TAB 3: KELOLA TEMPLATE */}
      {tab === "template" && canCompose ? (
        <div className="space-y-6">
          {/* Starter Template Gallery */}
          <Card>
            <CardHeader>
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Sparkles
                      className="h-4 w-4 text-blue-600"
                      aria-hidden="true"
                    />
                    <span>Starter Template Surat Sekolah Standar</span>
                  </CardTitle>
                  <CardDescription>
                    Belum punya file desain DOCX? Anda dapat mengunduh contoh
                    template standar untuk diedit di Microsoft Word atau
                    langsung memasangnya ke sistem.
                  </CardDescription>
                </div>
                {isAdmin ? (
                  <Button
                    type="button"
                    disabled={installingStarters || !driveConnected}
                    onClick={handleInstallStarterTemplates}
                  >
                    {installingStarters ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Plus className="h-4 w-4" />
                    )}
                    Pasang Semua Starter
                  </Button>
                ) : null}
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid gap-3 sm:grid-cols-2">
                {starterDefinitions.map((item) => {
                  const alreadyInstalled = templates.some(
                    (t) => t.code.toUpperCase() === item.code.toUpperCase()
                  );
                  return (
                    <div
                      key={item.code}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-blue-700">
                            {item.code}
                          </span>
                          {alreadyInstalled ? (
                            <Badge variant="success">Sudah Terpasang</Badge>
                          ) : (
                            <Badge variant="neutral">Belum Dipasang</Badge>
                          )}
                        </div>
                        <h4 className="mt-1.5 text-sm font-semibold text-slate-900">
                          {item.name}
                        </h4>
                        <p className="mt-1 text-xs text-slate-600">
                          {item.description}
                        </p>
                      </div>
                      <div>
                        <a
                          href={`/api/letters/starter/${item.code}`}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Unduh Contoh .docx
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          {/* Form upload template custom (khusus Admin) */}
          {isAdmin ? (
            <Card>
              <CardHeader>
                <CardTitle>Unggah Template Surat DOCX Baru</CardTitle>
                <CardDescription>
                  Gunakan kurung kurawal ganda di Microsoft Word, misalnya{" "}
                  <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs">
                    {`{{nama_siswa}}`}
                  </code>
                  ,{" "}
                  <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs">
                    {`{{nomor_surat}}`}
                  </code>
                  ,{" "}
                  <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs">
                    {`{{tanggal_surat}}`}
                  </code>
                  . Sistem akan mengekstrak daftar placeholder secara otomatis.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={handleUploadTemplate}
                  className="grid gap-4 sm:grid-cols-2"
                >
                  <div className="space-y-1.5">
                    <label
                      htmlFor="tpl-name"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Nama Template
                    </label>
                    <Input
                      id="tpl-name"
                      required
                      value={tplName}
                      onChange={(e) => setTplName(e.target.value)}
                      placeholder="Contoh: Surat Keterangan Kelakuan Baik"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="tpl-code"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Kode Jenis Surat
                    </label>
                    <Input
                      id="tpl-code"
                      required
                      value={tplCode}
                      onChange={(e) => setTplCode(e.target.value.toUpperCase())}
                      placeholder="Contoh: SKKB"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="tpl-pattern"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Pola Nomor Surat
                    </label>
                    <Input
                      id="tpl-pattern"
                      required
                      value={tplPattern}
                      onChange={(e) => setTplPattern(e.target.value)}
                    />
                    <p className="text-[11px] text-slate-500">
                      Token tersedia: <code>{`{seq}`}</code>,{" "}
                      <code>{`{code}`}</code>, <code>{`{roman_month}`}</code>,{" "}
                      <code>{`{month}`}</code>, <code>{`{year}`}</code>.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="tpl-file"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Berkas Template (.docx, maks. 5 MB)
                    </label>
                    <input
                      id="tpl-file"
                      type="file"
                      accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      onChange={(e) => setTplFile(e.target.files?.[0] ?? null)}
                      className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-blue-50 file:px-3 file:py-1 file:text-xs file:font-medium file:text-blue-700"
                    />
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <label
                      htmlFor="tpl-desc"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Deskripsi Penggunaan (Opsional)
                    </label>
                    <Input
                      id="tpl-desc"
                      value={tplDescription}
                      onChange={(e) => setTplDescription(e.target.value)}
                      placeholder="Keterangan singkat kapan template ini digunakan oleh Staff TU"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <Button
                      type="submit"
                      disabled={uploadingTemplate || !driveConnected}
                    >
                      {uploadingTemplate ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Upload className="h-4 w-4" />
                      )}
                      Unggah &amp; Ekstrak Placeholder
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          ) : null}

          {/* Daftar Template Terdaftar */}
          <Card>
            <CardHeader>
              <CardTitle>Daftar Template Surat Terdaftar</CardTitle>
              <CardDescription>
                {isAdmin
                  ? "Atur status aktif, pola nomor surat, dan label form placeholder untuk setiap template."
                  : "Daftar template aktif yang dapat digunakan untuk membuat surat resmi."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {templatesError ? (
                <ErrorState
                  title="Gagal memuat template"
                  description={templatesError}
                />
              ) : templates.length === 0 ? (
                <EmptyState
                  icon={Layers}
                  title="Belum ada template terdaftar"
                  description="Gunakan tombol Pasang Semua Starter di atas atau unggah template DOCX Anda sendiri."
                />
              ) : (
                <div className="space-y-3">
                  {templates.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-800">
                            {tpl.code}
                          </span>
                          <h4 className="text-sm font-semibold text-slate-900">
                            {tpl.name}
                          </h4>
                          <Badge
                            variant={tpl.is_active ? "success" : "neutral"}
                          >
                            {tpl.is_active ? "Aktif" : "Nonaktif"}
                          </Badge>
                        </div>
                        {tpl.description ? (
                          <p className="text-xs text-slate-600">
                            {tpl.description}
                          </p>
                        ) : null}
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                          <span>File: {tpl.original_filename}</span>
                          <span>
                            Ukuran: {formatUkuranFile(tpl.file_size_bytes)}
                          </span>
                          <span>Pola: {tpl.number_pattern}</span>
                          <span>
                            {tpl.placeholders.length} placeholder terdeteksi
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={`/api/letters/templates/${tpl.id}/download`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Unduh DOCX
                        </a>
                        {isAdmin ? (
                          <>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() => openEditTemplate(tpl)}
                            >
                              <PenLine className="h-3.5 w-3.5" />
                              Konfigurasi
                            </Button>
                            <Button
                              type="button"
                              variant="danger"
                              size="sm"
                              onClick={() => handleDeleteTemplate(tpl)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Modal Preview Data Surat */}
      {showPreviewModal && selectedTemplate ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  Konfirmasi &amp; Preview Data Surat
                </h3>
                <p className="text-xs text-slate-500">
                  Periksa kembali data sebelum menerbitkan nomor surat resmi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPreviewModal(false)}
                className="text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                Tutup
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-xs text-blue-950">
                <p>
                  <span className="font-semibold">Template:</span> [
                  {selectedTemplate.code}] {selectedTemplate.name}
                </p>
                <p className="mt-1">
                  <span className="font-semibold">Pola Nomor Surat:</span>{" "}
                  <span className="font-mono">{previewSampleNumber}</span>{" "}
                  (nomor urut final dialokasikan atomik saat finalisasi)
                </p>
                <p className="mt-1">
                  <span className="font-semibold">Tanggal Surat:</span>{" "}
                  {previewMergedData.kota_surat},{" "}
                  {previewMergedData.tanggal_surat}
                </p>
              </div>

              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {inputFields.map((field) => (
                  <div
                    key={field.key}
                    className="grid grid-cols-3 gap-3 px-4 py-2.5 text-xs"
                  >
                    <span className="font-medium text-slate-600">
                      {field.label}
                    </span>
                    <span className="col-span-2 whitespace-pre-wrap text-slate-900">
                      {previewMergedData[field.key] || "-"}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2 border-t border-slate-200 pt-4">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setShowPreviewModal(false)}
              >
                Kembali Edit
              </Button>
              <Button
                type="button"
                disabled={submittingAction !== null || !driveConnected}
                onClick={() => {
                  setShowPreviewModal(false);
                  void handleFinalizeLetter();
                }}
              >
                <FileCheck2 className="h-4 w-4" />
                Finalisasi &amp; Terbitkan Surat
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modal Detail Arsip Surat */}
      {inspectingLetter ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  Detail Surat{" "}
                  {inspectingLetter.letter_number ?? "(Draft Belum Bernomor)"}
                </h3>
                <p className="text-xs text-slate-500">
                  {inspectingLetter.template_name_snapshot} • Dibuat{" "}
                  {formatTanggalWaktuIndonesia(inspectingLetter.created_at)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingLetter(null)}
                className="text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                Tutup
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
                <div>
                  <span className="text-slate-500">Status:</span>{" "}
                  <Badge
                    variant={
                      inspectingLetter.status === "final"
                        ? "success"
                        : "warning"
                    }
                  >
                    {inspectingLetter.status === "final" ? "Final" : "Draft"}
                  </Badge>
                </div>
                <div>
                  <span className="text-slate-500">Tanggal Surat:</span>{" "}
                  <span className="font-medium text-slate-900">
                    {inspectingLetter.letter_date}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Pembuat:</span>{" "}
                  <span className="font-medium text-slate-900">
                    {inspectingLetter.creator_name ?? "-"}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Arsip Folder:</span>{" "}
                  <span className="font-medium text-slate-900">
                    {inspectingLetter.archive_folder_name ??
                      "Tata Usaha / Surat Keluar"}
                  </span>
                </div>
                {inspectingLetter.finalized_at ? (
                  <div className="sm:col-span-2">
                    <span className="text-slate-500">Difinalisasi:</span>{" "}
                    <span className="font-medium text-slate-900">
                      {formatTanggalWaktuIndonesia(
                        inspectingLetter.finalized_at
                      )}{" "}
                      oleh {inspectingLetter.finalizer_name ?? "-"}
                    </span>
                  </div>
                ) : null}
              </div>

              <div>
                <p className="mb-2 font-semibold text-slate-700">
                  Data Isian Surat
                </p>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {Object.entries(inspectingLetter.form_data).map(([k, v]) => (
                    <div
                      key={k}
                      className="grid grid-cols-3 gap-3 px-4 py-2 text-xs"
                    >
                      <span className="font-mono text-slate-500">{k}</span>
                      <span className="col-span-2 whitespace-pre-wrap text-slate-900">
                        {v || "-"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2 border-t border-slate-200 pt-4">
              {inspectingLetter.status === "final" ? (
                <a
                  href={`/api/letters/${inspectingLetter.id}/download`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
                >
                  <Download className="h-4 w-4" />
                  Unduh DOCX Final
                </a>
              ) : null}
              <Button
                type="button"
                variant="secondary"
                onClick={() => setInspectingLetter(null)}
              >
                Tutup
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modal Konfigurasi Template (Admin) */}
      {editingTemplate ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  Konfigurasi Template &amp; Placeholder
                </h3>
                <p className="text-xs text-slate-500">
                  Sesuaikan label, tipe kolom, atau status aktif template{" "}
                  {editingTemplate.code}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingTemplate(null)}
                className="text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                Tutup
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Nama Template
                  </label>
                  <Input
                    value={editTplName}
                    onChange={(e) => setEditTplName(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Kode Surat
                  </label>
                  <Input
                    value={editTplCode}
                    onChange={(e) =>
                      setEditTplCode(e.target.value.toUpperCase())
                    }
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Pola Nomor Surat
                  </label>
                  <Input
                    value={editTplPattern}
                    onChange={(e) => setEditTplPattern(e.target.value)}
                  />
                </div>
                <div className="flex items-center gap-2 pt-5">
                  <input
                    id="edit-tpl-active"
                    type="checkbox"
                    checked={editTplActive}
                    onChange={(e) => setEditTplActive(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <label
                    htmlFor="edit-tpl-active"
                    className="text-xs font-medium text-slate-700"
                  >
                    Template Aktif (dapat dipakai Staff TU)
                  </label>
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700">
                    Deskripsi
                  </label>
                  <Input
                    value={editTplDescription}
                    onChange={(e) => setEditTplDescription(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-200 pt-4">
                <p className="text-xs font-semibold text-slate-800">
                  Konfigurasi Field Placeholder
                </p>
                <div className="space-y-2">
                  {editTplFields.map((field, idx) => (
                    <div
                      key={field.key}
                      className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-12 sm:items-center"
                    >
                      <div className="sm:col-span-3">
                        <span className="font-mono text-xs font-semibold text-slate-800">
                          {`{{${field.key}}}`}
                        </span>
                        <p className="text-[11px] text-slate-500">
                          {field.source === "system"
                            ? "Otomatis Sistem"
                            : "Input Form TU"}
                        </p>
                      </div>
                      <div className="sm:col-span-4">
                        <Input
                          value={field.label}
                          onChange={(e) =>
                            setEditTplFields((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, label: e.target.value }
                                  : item
                              )
                            )
                          }
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <select
                          disabled={field.source === "system"}
                          value={field.type}
                          onChange={(e) =>
                            setEditTplFields((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      type: e.target
                                        .value as LetterPlaceholderField["type"],
                                    }
                                  : item
                              )
                            )
                          }
                          className="flex h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900 disabled:bg-slate-100"
                        >
                          <option value="text">Teks Singkat</option>
                          <option value="textarea">Paragraf</option>
                          <option value="date">Tanggal</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-1.5 sm:col-span-2">
                        <input
                          type="checkbox"
                          disabled={field.source === "system"}
                          checked={field.required}
                          onChange={(e) =>
                            setEditTplFields((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, required: e.target.checked }
                                  : item
                              )
                            )
                          }
                        />
                        <span className="text-xs text-slate-700">Wajib</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2 border-t border-slate-200 pt-4">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setEditingTemplate(null)}
              >
                Batal
              </Button>
              <Button
                type="button"
                disabled={isPending}
                onClick={handleSaveTemplateChanges}
              >
                {isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Simpan Konfigurasi
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
