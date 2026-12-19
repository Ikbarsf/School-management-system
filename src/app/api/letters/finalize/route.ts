import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { recordAuditLog } from "@/lib/audit/service";
import { resolveCurrentSession } from "@/lib/auth/session";
import {
  deleteDriveFile,
  downloadDriveFile,
  uploadDriveFile,
} from "@/lib/google-drive/drive-api";
import { GoogleDriveReconnectRequiredError } from "@/lib/google-drive/oauth";
import {
  getAuthorizedDriveContext,
  getSchoolSettings,
} from "@/lib/google-drive/service";
import {
  DocxTemplateError,
  LETTER_TEMPLATE_MIME_TYPE,
} from "@/lib/letters/docx";
import { resolveLetterArchiveDriveFolder } from "@/lib/letters/queries";
import { letterFormInputSchema } from "@/lib/letters/schemas";
import {
  executeLetterFinalizationWithCompensation,
  LetterWorkflowError,
} from "@/lib/letters/workflow";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const session = await resolveCurrentSession();
  if (
    session.status === "unauthenticated" ||
    session.status === "unconfigured"
  ) {
    return NextResponse.json(
      { error: "Sesi login Anda tidak ditemukan." },
      { status: 401 }
    );
  }
  if (session.status !== "authenticated") {
    return NextResponse.json(
      { error: "Akun Anda tidak aktif." },
      { status: 403 }
    );
  }
  if (session.profile.role !== "admin" && session.profile.role !== "staff_tu") {
    return NextResponse.json(
      { error: "Hanya Admin atau Staff TU yang dapat memfinalisasi surat." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Payload JSON tidak valid." },
      { status: 400 }
    );
  }

  const parsed = letterFormInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Data isian surat tidak valid.",
      },
      { status: 400 }
    );
  }

  const {
    letterId: existingLetterId,
    templateId,
    letterDate,
    archiveFolderId,
    formData,
  } = parsed.data;

  const supabase = await createServerSupabaseClient();
  const admin = createAdminSupabaseClient();

  if (archiveFolderId && session.profile.role !== "admin") {
    const { data: canUpload, error: permErr } = await supabase.rpc(
      "can_upload_folder",
      { p_folder_id: archiveFolderId }
    );
    if (permErr || !canUpload) {
      return NextResponse.json(
        {
          error:
            "Anda tidak memiliki izin mengarsipkan surat ke folder yang dipilih.",
        },
        { status: 403 }
      );
    }
  }

  const { data: template, error: tplErr } = await supabase
    .from("letter_templates")
    .select(
      "id, code, name, drive_file_id, placeholders, number_pattern, is_active"
    )
    .eq("id", templateId)
    .maybeSingle();

  if (tplErr || !template) {
    return NextResponse.json(
      { error: "Template surat tidak ditemukan atau tidak aktif." },
      { status: 404 }
    );
  }
  if (!template.is_active) {
    return NextResponse.json(
      {
        error:
          "Template surat sudah dinonaktifkan dan tidak dapat difinalisasi.",
      },
      { status: 400 }
    );
  }

  let targetLetterId = existingLetterId ?? crypto.randomUUID();
  let isNewRecord = true;

  if (existingLetterId) {
    const { data: existingLetter, error: existErr } = await supabase
      .from("letters")
      .select("id, status")
      .eq("id", existingLetterId)
      .maybeSingle();

    if (existErr || !existingLetter) {
      return NextResponse.json(
        { error: "Draft surat tidak ditemukan." },
        { status: 404 }
      );
    }
    if (existingLetter.status === "final") {
      return NextResponse.json(
        {
          error:
            "Surat ini sudah difinalisasi dan tidak dapat digenerate ulang.",
        },
        { status: 409 }
      );
    }
    targetLetterId = existingLetter.id;
    isNewRecord = false;
  }

  const { settings: schoolSettings } = await getSchoolSettings();

  try {
    const result = await executeLetterFinalizationWithCompensation({
      letterId: targetLetterId,
      isNewRecord,
      template,
      letterDate,
      formData,
      archiveFolderId: archiveFolderId ?? null,
      schoolSettings,
      actorId: session.profile.id,
      downloadTemplateFromDrive: async (driveFileId) => {
        const { accessToken } = await getAuthorizedDriveContext();
        const res = await downloadDriveFile({ accessToken, driveFileId });
        return new Uint8Array(await res.arrayBuffer());
      },
      allocateNextSequence: async ({ scopeKey, year }) => {
        const { data: seq, error: seqErr } = await admin.rpc(
          "allocate_next_letter_number",
          {
            p_scope_key: scopeKey,
            p_year: year,
          }
        );
        if (seqErr || typeof seq !== "number") {
          throw new LetterWorkflowError(
            seqErr?.message ?? "Gagal mengalokasikan nomor urut surat.",
            500
          );
        }
        return seq;
      },
      resolveArchiveDriveFolder: resolveLetterArchiveDriveFolder,
      uploadGeneratedDocx: async (params) => {
        const uploaded = await uploadDriveFile({
          accessToken: params.accessToken,
          name: params.name,
          mimeType: LETTER_TEMPLATE_MIME_TYPE,
          content: params.content,
          parentDriveFolderId: params.parentDriveFolderId,
        });
        return { id: uploaded.id };
      },
      deleteFromDrive: deleteDriveFile,
      persistFinalizedLetter: async (payload) => {
        if (payload.isNewRecord) {
          const { error } = await admin.from("letters").insert({
            id: payload.letterId,
            template_id: payload.templateId,
            template_name_snapshot: payload.templateNameSnapshot,
            template_code_snapshot: payload.templateCodeSnapshot,
            letter_number: payload.letterNumber,
            sequence_number: payload.sequenceNumber,
            sequence_year: payload.sequenceYear,
            letter_date: payload.letterDate,
            recipient_name: payload.recipientName,
            subject: payload.subject,
            form_data: payload.formData,
            generated_drive_file_id: payload.generatedDriveFileId,
            generated_filename: payload.generatedFilename,
            generated_file_size_bytes: payload.generatedFileSizeBytes,
            archive_folder_id: payload.archiveFolderId,
            status: "final",
            created_by: payload.actorId,
            finalized_by: payload.actorId,
            finalized_at: payload.finalizedAt,
          });
          return { error: error ? error.message : null };
        }

        const { error } = await admin
          .from("letters")
          .update({
            template_id: payload.templateId,
            template_name_snapshot: payload.templateNameSnapshot,
            template_code_snapshot: payload.templateCodeSnapshot,
            letter_number: payload.letterNumber,
            sequence_number: payload.sequenceNumber,
            sequence_year: payload.sequenceYear,
            letter_date: payload.letterDate,
            recipient_name: payload.recipientName,
            subject: payload.subject,
            form_data: payload.formData,
            generated_drive_file_id: payload.generatedDriveFileId,
            generated_filename: payload.generatedFilename,
            generated_file_size_bytes: payload.generatedFileSizeBytes,
            archive_folder_id: payload.archiveFolderId,
            status: "final",
            finalized_by: payload.actorId,
            finalized_at: payload.finalizedAt,
          })
          .eq("id", payload.letterId)
          .eq("status", "draft");

        return { error: error ? error.message : null };
      },
      writeAuditLog: async (entry) => {
        await recordAuditLog({
          actorId: session.profile.id,
          actorName: session.profile.full_name,
          actorRole: session.profile.role,
          action: entry.action,
          entityType: "letter",
          entityId: entry.entityId,
          folderId: entry.folderId,
          metadata: entry.metadata,
        });
      },
    });

    revalidatePath("/surat");
    revalidatePath("/dashboard");
    revalidatePath("/pengaturan/audit");
    revalidatePath("/pengaturan/laporan");

    return NextResponse.json({
      letterId: result.letterId,
      letterNumber: result.letterNumber,
      generatedFilename: result.generatedFilename,
      message: `Surat resmi berhasil diterbitkan dengan nomor ${result.letterNumber}.`,
    });
  } catch (err) {
    if (
      err instanceof LetterWorkflowError ||
      err instanceof DocxTemplateError
    ) {
      return NextResponse.json(
        { error: err.message },
        { status: err instanceof LetterWorkflowError ? err.statusCode : 400 }
      );
    }
    if (err instanceof GoogleDriveReconnectRequiredError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Terjadi kesalahan saat memfinalisasi surat.",
      },
      { status: 500 }
    );
  }
}
