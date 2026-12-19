import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { recordAuditLog } from "@/lib/audit/service";
import { resolveCurrentSession } from "@/lib/auth/session";
import { downloadDriveFile } from "@/lib/google-drive/drive-api";
import { GoogleDriveReconnectRequiredError } from "@/lib/google-drive/oauth";
import { getAuthorizedDriveContext } from "@/lib/google-drive/service";
import { LETTER_TEMPLATE_MIME_TYPE } from "@/lib/letters/docx";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const uuidSchema = z.string().uuid();

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await resolveCurrentSession();
  if (
    session.status === "unauthenticated" ||
    session.status === "unconfigured"
  ) {
    return NextResponse.json(
      { error: "Anda harus login untuk mengunduh arsip surat." },
      { status: 401 }
    );
  }
  if (session.status !== "authenticated") {
    return NextResponse.json(
      { error: "Akun Anda tidak aktif." },
      { status: 403 }
    );
  }

  const profile = session.profile;
  if (
    profile.role !== "admin" &&
    profile.role !== "staff_tu" &&
    profile.role !== "kepala_sekolah"
  ) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin mengunduh arsip surat." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json(
      { error: "ID surat tidak valid." },
      { status: 400 }
    );
  }

  const supabase = await createServerSupabaseClient();
  // Ambil metadata via client terikat RLS (tidak pernah menerima drive_file_id dari client)
  const { data: letter, error } = await supabase
    .from("letters")
    .select(
      "id, letter_number, template_name_snapshot, recipient_name, generated_drive_file_id, generated_filename, archive_folder_id, status"
    )
    .eq("id", id)
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: "Gagal membaca metadata surat." },
      { status: 500 }
    );
  }
  if (!letter) {
    return NextResponse.json(
      {
        error:
          "Arsip surat tidak ditemukan atau Anda tidak memiliki izin melihatnya.",
      },
      { status: 404 }
    );
  }

  if (letter.status !== "final" || !letter.generated_drive_file_id) {
    return NextResponse.json(
      {
        error:
          "Surat ini masih berstatus Draft dan belum memiliki berkas DOCX final.",
      },
      { status: 400 }
    );
  }

  if (profile.role === "kepala_sekolah" && letter.archive_folder_id) {
    const { data: canDownload, error: dlErr } = await supabase.rpc(
      "can_download_folder",
      { p_folder_id: letter.archive_folder_id }
    );
    if (dlErr || !canDownload) {
      return NextResponse.json(
        {
          error:
            "Anda hanya memiliki izin melihat ringkasan arsip surat pada folder ini, tanpa izin unduh berkas.",
        },
        { status: 403 }
      );
    }
  }

  try {
    const { accessToken } = await getAuthorizedDriveContext();
    const driveResponse = await downloadDriveFile({
      accessToken,
      driveFileId: letter.generated_drive_file_id,
    });

    await recordAuditLog({
      actorId: profile.id,
      actorName: profile.full_name,
      actorRole: profile.role,
      action: "letter.download",
      entityType: "letter",
      entityId: letter.id,
      folderId: letter.archive_folder_id,
      metadata: {
        letterNumber: letter.letter_number,
        templateName: letter.template_name_snapshot,
        recipientName: letter.recipient_name,
      },
    });

    const filename = (
      letter.generated_filename ?? "surat-resmi.docx"
    ).replaceAll('"', "");
    return new NextResponse(driveResponse.body, {
      status: 200,
      headers: {
        "Content-Type": LETTER_TEMPLATE_MIME_TYPE,
        "Content-Disposition": `attachment; filename="${filename}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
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
            : "Gagal mengunduh arsip surat dari Google Drive.",
      },
      { status: 500 }
    );
  }
}
