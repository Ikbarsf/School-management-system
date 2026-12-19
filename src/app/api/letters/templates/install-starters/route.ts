import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { recordAuditLog } from "@/lib/audit/service";
import { resolveCurrentSession } from "@/lib/auth/session";
import { deleteDriveFile, uploadDriveFile } from "@/lib/google-drive/drive-api";
import { GoogleDriveReconnectRequiredError } from "@/lib/google-drive/oauth";
import { LETTER_TEMPLATE_MIME_TYPE } from "@/lib/letters/docx";
import { ensureSystemTemplateDriveFolder } from "@/lib/letters/queries";
import { STARTER_LETTER_TEMPLATES } from "@/lib/letters/starter-templates";
import { executeTemplateUploadWithCompensation } from "@/lib/letters/workflow";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export async function POST() {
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
      { error: "Hanya Admin yang dapat memasang template standar." },
      { status: 403 }
    );
  }

  try {
    const admin = createAdminSupabaseClient();
    const { data: existingRows, error: listError } = await admin
      .from("letter_templates")
      .select("code");

    if (listError) {
      return NextResponse.json(
        {
          error:
            "Gagal memeriksa daftar template. Pastikan migrasi Fase 5 sudah diterapkan.",
        },
        { status: 500 }
      );
    }

    const existingCodes = new Set(
      (existingRows ?? []).map((row) => row.code.toUpperCase())
    );
    const missingStarters = STARTER_LETTER_TEMPLATES.filter(
      (starter) => !existingCodes.has(starter.code.toUpperCase())
    );

    if (missingStarters.length === 0) {
      return NextResponse.json({
        installedCount: 0,
        message: "Semua template standar sekolah sudah terpasang.",
      });
    }

    const driveFolderCtx = await ensureSystemTemplateDriveFolder();
    let installedCount = 0;

    for (const starter of missingStarters) {
      const templateId = crypto.randomUUID();
      const bytes = starter.buildDocxBytes();

      await executeTemplateUploadWithCompensation({
        templateId,
        code: starter.code,
        name: starter.name,
        description: starter.description,
        numberPattern: starter.numberPattern,
        originalFilename: starter.filename,
        fileBytes: bytes,
        createdBy: session.profile.id,
        ensureTemplateDriveFolder: async () => driveFolderCtx,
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
            return { error: error.message };
          }
          return { error: null };
        },
        writeAuditLog: async () => undefined,
      });

      installedCount += 1;
    }

    await recordAuditLog({
      actorId: session.profile.id,
      actorName: session.profile.full_name,
      actorRole: session.profile.role,
      action: "letter_template.install_starters",
      entityType: "letter_template",
      metadata: {
        installedCount,
        codes: missingStarters.map((s) => s.code),
      },
    });

    revalidatePath("/surat");
    revalidatePath("/pengaturan/audit");

    return NextResponse.json({
      installedCount,
      message: `Berhasil memasang ${installedCount} template surat standar ke Google Drive dan database.`,
    });
  } catch (err) {
    if (err instanceof GoogleDriveReconnectRequiredError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal memasang template standar sekolah.",
      },
      { status: 500 }
    );
  }
}
