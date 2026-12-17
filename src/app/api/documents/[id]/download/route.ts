import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { recordAuditLog } from "@/lib/audit/service";
import { resolveCurrentSession } from "@/lib/auth/session";
import {
  DocumentAccessDeniedError,
  executeAuthorizedDocumentDownload,
} from "@/lib/documents/workflow";
import { downloadDriveFile } from "@/lib/google-drive/drive-api";
import { GoogleDriveReconnectRequiredError } from "@/lib/google-drive/oauth";
import { getAuthorizedDriveContext } from "@/lib/google-drive/service";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const uuidSchema = z.string().uuid();

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await resolveCurrentSession();
  if (
    session.status === "unauthenticated" ||
    session.status === "unconfigured"
  ) {
    return NextResponse.json(
      { error: "Anda harus login untuk mengakses dokumen." },
      { status: 401 }
    );
  }
  if (session.status !== "authenticated") {
    return NextResponse.json(
      { error: "Akun Anda tidak aktif." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json(
      { error: "ID dokumen tidak valid." },
      { status: 400 }
    );
  }

  const modeParam = request.nextUrl.searchParams.get("mode");
  const mode = modeParam === "preview" ? "preview" : "download";
  const profile = session.profile;
  const supabase = await createServerSupabaseClient();

  // Ambil metadata dokumen via client terikat RLS (tidak pernah menerima drive_file_id dari client)
  const { data: doc, error: docError } = await supabase
    .from("documents")
    .select(
      "id, folder_id, name, original_filename, drive_file_id, mime_type, file_extension, file_size_bytes, status"
    )
    .eq("id", id)
    .maybeSingle();

  if (docError) {
    return NextResponse.json(
      { error: "Gagal membaca metadata dokumen." },
      { status: 500 }
    );
  }

  if (!doc) {
    return NextResponse.json(
      {
        error:
          "Dokumen tidak ditemukan atau Anda tidak memiliki izin melihatnya.",
      },
      { status: 404 }
    );
  }

  const isAdmin = profile.role === "admin";
  let canView = isAdmin;
  let canDownload = isAdmin;
  let canManage = isAdmin;

  if (!isAdmin) {
    const { data: permRows } = await supabase.rpc(
      "effective_folder_permissions",
      { p_folder_id: doc.folder_id }
    );
    const eff = permRows?.[0];
    canView = Boolean(eff?.can_view);
    canDownload = Boolean(eff?.can_download);
    canManage = Boolean(eff?.can_manage);
  }

  try {
    const { driveResponse, isInline, downloadFilename } =
      await executeAuthorizedDocumentDownload({
        document: doc,
        canView,
        canDownload,
        canManage,
        mode,
        fetchDriveStream: async (driveFileId) => {
          const { accessToken } = await getAuthorizedDriveContext();
          return downloadDriveFile({ accessToken, driveFileId });
        },
        writeAuditLog: async (action) => {
          await recordAuditLog({
            actorId: profile.id,
            actorName: profile.full_name,
            actorRole: profile.role,
            action,
            entityType: "document",
            entityId: doc.id,
            folderId: doc.folder_id,
            metadata: {
              documentName: doc.name,
              originalFilename: doc.original_filename,
              mode,
            },
          });
        },
      });

    const headers = new Headers();
    headers.set("Content-Type", doc.mime_type);
    headers.set(
      "Content-Disposition",
      `${isInline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(
        downloadFilename
      )}`
    );
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Cache-Control", "private, no-store");
    if (doc.file_size_bytes > 0) {
      headers.set("Content-Length", String(doc.file_size_bytes));
    }

    return new NextResponse(driveResponse.body, {
      status: 200,
      headers,
    });
  } catch (err) {
    if (err instanceof DocumentAccessDeniedError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }

    if (err instanceof GoogleDriveReconnectRequiredError) {
      return NextResponse.json(
        {
          error:
            "Integrasi Google Drive perlu dihubungkan ulang oleh Admin sebelum berkas dapat diunduh.",
        },
        { status: 503 }
      );
    }

    console.error(
      "[document-download]",
      err instanceof Error ? err.message : "Download failed"
    );

    return NextResponse.json(
      { error: "Gagal mengambil berkas dokumen dari Google Drive." },
      { status: 500 }
    );
  }
}
