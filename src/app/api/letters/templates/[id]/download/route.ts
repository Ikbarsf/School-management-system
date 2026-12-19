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
      { error: "Anda harus login untuk mengunduh template." },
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
      { error: "Anda tidak memiliki izin mengakses template surat." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json(
      { error: "ID template tidak valid." },
      { status: 400 }
    );
  }

  const supabase = await createServerSupabaseClient();
  const { data: template, error } = await supabase
    .from("letter_templates")
    .select("id, code, name, drive_file_id, original_filename")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: "Gagal membaca metadata template surat." },
      { status: 500 }
    );
  }
  if (!template) {
    return NextResponse.json(
      { error: "Template surat tidak ditemukan atau tidak aktif." },
      { status: 404 }
    );
  }

  try {
    const { accessToken } = await getAuthorizedDriveContext();
    const driveResponse = await downloadDriveFile({
      accessToken,
      driveFileId: template.drive_file_id,
    });

    await recordAuditLog({
      actorId: session.profile.id,
      actorName: session.profile.full_name,
      actorRole: session.profile.role,
      action: "letter_template.download",
      entityType: "letter_template",
      entityId: template.id,
      metadata: {
        templateCode: template.code,
        templateName: template.name,
      },
    });

    const filename = template.original_filename.replaceAll('"', "");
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
            : "Gagal mengunduh template dari Google Drive.",
      },
      { status: 500 }
    );
  }
}
