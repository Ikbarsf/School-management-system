import { NextResponse, type NextRequest } from "next/server";
import { resolveCurrentSession } from "@/lib/auth/session";
import { LETTER_TEMPLATE_MIME_TYPE } from "@/lib/letters/docx";
import { STARTER_LETTER_TEMPLATES } from "@/lib/letters/starter-templates";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const session = await resolveCurrentSession();
  if (
    session.status === "unauthenticated" ||
    session.status === "unconfigured"
  ) {
    return NextResponse.json(
      { error: "Anda harus login untuk mengunduh contoh template." },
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
      { error: "Anda tidak memiliki izin mengunduh template surat." },
      { status: 403 }
    );
  }

  const { code } = await context.params;
  const normalizedCode = code.trim().toUpperCase();
  const starter = STARTER_LETTER_TEMPLATES.find(
    (item) => item.code === normalizedCode
  );

  if (!starter) {
    return NextResponse.json(
      { error: "Contoh template surat tidak ditemukan." },
      { status: 404 }
    );
  }

  const bytes = starter.buildDocxBytes();
  const body = new Blob([Uint8Array.from(bytes)], {
    type: LETTER_TEMPLATE_MIME_TYPE,
  });

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": LETTER_TEMPLATE_MIME_TYPE,
      "Content-Disposition": `attachment; filename="${starter.filename}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}
