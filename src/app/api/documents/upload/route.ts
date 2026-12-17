import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { recordAuditLog } from "@/lib/audit/service";
import { resolveCurrentSession } from "@/lib/auth/session";
import {
  DocumentValidationError,
  validateUploadedDocument,
} from "@/lib/documents/validation";
import {
  DocumentUploadPersistenceError,
  executeDocumentUploadWithCompensation,
} from "@/lib/documents/workflow";
import { deleteDriveFile, uploadDriveFile } from "@/lib/google-drive/drive-api";
import { GoogleDriveReconnectRequiredError } from "@/lib/google-drive/oauth";
import {
  ensureAppFolderSyncedToDrive,
  getAuthorizedDriveContext,
} from "@/lib/google-drive/service";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const uploadMetaSchema = z.object({
  folderId: z.string().uuid("ID folder tujuan tidak valid."),
  displayName: z
    .string()
    .trim()
    .max(180, "Nama dokumen maksimal 180 karakter.")
    .optional(),
  description: z
    .string()
    .trim()
    .max(500, "Deskripsi dokumen maksimal 500 karakter.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export async function POST(request: NextRequest) {
  const session = await resolveCurrentSession();
  if (
    session.status === "unauthenticated" ||
    session.status === "unconfigured"
  ) {
    return NextResponse.json(
      { error: "Sesi login Anda tidak ditemukan atau telah berakhir." },
      { status: 401 }
    );
  }
  if (session.status !== "authenticated") {
    return NextResponse.json(
      { error: "Akun Anda tidak aktif atau tidak memiliki akses." },
      { status: 403 }
    );
  }

  const profile = session.profile;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Permintaan unggah tidak valid (gunakan multipart/form-data)." },
      { status: 400 }
    );
  }

  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof File)) {
    return NextResponse.json(
      { error: "Pilih berkas yang akan diunggah terlebih dahulu." },
      { status: 400 }
    );
  }

  const parsedMeta = uploadMetaSchema.safeParse({
    folderId: formData.get("folderId"),
    displayName:
      typeof formData.get("name") === "string"
        ? (formData.get("name") as string)
        : undefined,
    description:
      typeof formData.get("description") === "string"
        ? (formData.get("description") as string)
        : undefined,
  });

  if (!parsedMeta.success) {
    return NextResponse.json(
      {
        error:
          parsedMeta.error.issues[0]?.message ??
          "Parameter unggah dokumen tidak valid.",
      },
      { status: 400 }
    );
  }

  const { folderId, displayName, description } = parsedMeta.data;
  const supabase = await createServerSupabaseClient();

  // Verifikasi folder tujuan ada & belum diarsipkan (pakai admin check untuk kasus upload-only tanpa view, lalu cek izin upload via RPC)
  const isAdmin = profile.role === "admin";
  if (!isAdmin) {
    const { data: canUpload, error: permError } = await supabase.rpc(
      "can_upload_folder",
      { p_folder_id: folderId }
    );

    if (permError || !canUpload) {
      return NextResponse.json(
        { error: "Anda tidak memiliki izin mengunggah dokumen ke folder ini." },
        { status: 403 }
      );
    }
  }

  // Cek status arsip folder (gunakan admin client jika user upload-only tidak memiliki select pada folder)
  const folderLookupClient = process.env.SUPABASE_SERVICE_ROLE_KEY
    ? createAdminSupabaseClient()
    : supabase;

  const { data: targetFolder } = await folderLookupClient
    .from("folders")
    .select("id, name, is_archived")
    .eq("id", folderId)
    .maybeSingle();

  if (!targetFolder) {
    return NextResponse.json(
      { error: "Folder tujuan tidak ditemukan." },
      { status: 404 }
    );
  }

  if (targetFolder.is_archived) {
    return NextResponse.json(
      {
        error:
          "Folder tujuan sedang diarsipkan dan tidak menerima unggahan dokumen baru.",
      },
      { status: 400 }
    );
  }

  // Validasi file di server (ukuran, ekstensi, MIME, magic bytes)
  const bytes = new Uint8Array(await fileEntry.arrayBuffer());
  let validated;
  try {
    validated = validateUploadedDocument({
      fileName: fileEntry.name,
      declaredMimeType: fileEntry.type,
      bytes,
      displayName,
    });
  } catch (err) {
    if (err instanceof DocumentValidationError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: "Berkas gagal divalidasi di server." },
      { status: 400 }
    );
  }

  const documentId = crypto.randomUUID();

  try {
    const result = await executeDocumentUploadWithCompensation({
      documentId,
      actor: {
        id: profile.id,
        fullName: profile.full_name,
        role: profile.role,
      },
      folderId,
      description,
      validated,
      bytes,
      ensureTargetDriveFolderId: async () => {
        const ctx = await getAuthorizedDriveContext();
        const driveFolderId = await ensureAppFolderSyncedToDrive(folderId);
        return { accessToken: ctx.accessToken, driveFolderId };
      },
      uploadToDrive: async (args) => uploadDriveFile(args),
      deleteFromDrive: async (args) => deleteDriveFile(args),
      insertActiveDocument: async (record) => {
        const { error } = await supabase.from("documents").insert(record);
        return { error: error ? error.message : null };
      },
      insertFailedReconciliation: async (record) => {
        if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return;
        const admin = createAdminSupabaseClient();
        await admin.from("documents").insert(record);
      },
      writeAuditLog: async (entry) => {
        await recordAuditLog({
          actorId: profile.id,
          actorName: profile.full_name,
          actorRole: profile.role,
          action: entry.action,
          entityType: "document",
          entityId: entry.entityId,
          folderId: entry.folderId,
          metadata: {
            ...entry.metadata,
            folderName: targetFolder.name,
          },
        });
      },
    });

    revalidatePath("/dokumen");
    revalidatePath("/dashboard");

    return NextResponse.json(
      {
        ok: true,
        message: `Dokumen "${result.name}" berhasil diunggah.`,
        document: result,
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof GoogleDriveReconnectRequiredError) {
      return NextResponse.json(
        {
          error:
            "Koneksi Google Drive belum aktif atau perlu dihubungkan ulang oleh Admin.",
        },
        { status: 503 }
      );
    }

    if (err instanceof DocumentUploadPersistenceError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }

    console.error(
      "[document-upload]",
      err instanceof Error ? err.message : "Upload failed"
    );

    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Terjadi kesalahan saat mengunggah dokumen ke Google Drive.",
      },
      { status: 500 }
    );
  }
}
