import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { recordAuditLog } from "@/lib/audit/service";
import { resolveCurrentSession } from "@/lib/auth/session";
import {
  DocumentValidationError,
  validateUploadedDocument,
} from "@/lib/documents/validation";
import { deleteDriveFile, uploadDriveFile } from "@/lib/google-drive/drive-api";
import { GoogleDriveReconnectRequiredError } from "@/lib/google-drive/oauth";
import {
  DocxTemplateError,
  LETTER_TEMPLATE_MIME_TYPE,
} from "@/lib/letters/docx";
import { ensureSystemTemplateDriveFolder } from "@/lib/letters/queries";
import { createLetterTemplateMetaSchema } from "@/lib/letters/schemas";
import {
  executeTemplateUploadWithCompensation,
  LetterWorkflowError,
} from "@/lib/letters/workflow";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

const MAX_TEMPLATE_SIZE_BYTES = 5 * 1024 * 1024;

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
  if (session.profile.role !== "admin") {
    return NextResponse.json(
      { error: "Hanya Admin yang dapat mengunggah template surat baru." },
      { status: 403 }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Format unggahan tidak valid (gunakan multipart/form-data)." },
      { status: 400 }
    );
  }

  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof File)) {
    return NextResponse.json(
      { error: "Pilih file template .docx terlebih dahulu." },
      { status: 400 }
    );
  }

  const parsed = createLetterTemplateMetaSchema.safeParse({
    name: formData.get("name"),
    code: formData.get("code"),
    description:
      typeof formData.get("description") === "string"
        ? (formData.get("description") as string)
        : undefined,
    numberPattern:
      typeof formData.get("numberPattern") === "string" &&
      (formData.get("numberPattern") as string).trim().length > 0
        ? (formData.get("numberPattern") as string)
        : undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          "Metadata template surat tidak valid.",
      },
      { status: 400 }
    );
  }

  const bytes = new Uint8Array(await fileEntry.arrayBuffer());

  try {
    const validatedFile = validateUploadedDocument({
      fileName: fileEntry.name,
      declaredMimeType: fileEntry.type,
      bytes,
      maxSizeBytes: MAX_TEMPLATE_SIZE_BYTES,
    });

    if (validatedFile.extension !== "docx") {
      return NextResponse.json(
        { error: "Template surat harus berformat Microsoft Word (.docx)." },
        { status: 400 }
      );
    }

    const admin = createAdminSupabaseClient();
    const { data: existingCode } = await admin
      .from("letter_templates")
      .select("id")
      .eq("code", parsed.data.code)
      .maybeSingle();

    if (existingCode) {
      return NextResponse.json(
        {
          error: `Kode template "${parsed.data.code}" sudah digunakan. Gunakan kode lain.`,
        },
        { status: 409 }
      );
    }

    const templateId = crypto.randomUUID();
    const result = await executeTemplateUploadWithCompensation({
      templateId,
      code: parsed.data.code,
      name: parsed.data.name,
      description: parsed.data.description,
      numberPattern: parsed.data.numberPattern,
      originalFilename: validatedFile.sanitizedOriginalFilename,
      fileBytes: bytes,
      createdBy: session.profile.id,
      ensureTemplateDriveFolder: ensureSystemTemplateDriveFolder,
      uploadToDrive: async (params) => {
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
      insertTemplateRecord: async (record) => {
        const { error } = await admin.from("letter_templates").insert(record);
        if (error) {
          if (error.code === "23505") {
            return {
              error: `Kode template "${record.code}" sudah terdaftar.`,
            };
          }
          return { error: "Gagal menyimpan metadata template ke database." };
        }
        return { error: null };
      },
      writeAuditLog: async (entry) => {
        await recordAuditLog({
          actorId: session.profile.id,
          actorName: session.profile.full_name,
          actorRole: session.profile.role,
          action: entry.action,
          entityType: "letter_template",
          entityId: entry.entityId,
          metadata: entry.metadata,
        });
      },
    });

    revalidatePath("/surat");
    revalidatePath("/pengaturan/audit");

    return NextResponse.json({
      templateId: result.templateId,
      placeholdersCount: result.placeholders.length,
      message: `Template "${parsed.data.name}" berhasil diunggah (${result.placeholders.length} placeholder terdeteksi).`,
    });
  } catch (err) {
    if (
      err instanceof DocumentValidationError ||
      err instanceof DocxTemplateError ||
      err instanceof LetterWorkflowError
    ) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof GoogleDriveReconnectRequiredError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Terjadi kesalahan saat mengunggah template surat.",
      },
      { status: 500 }
    );
  }
}
