import { NextResponse, type NextRequest } from "next/server";
import { hasPublicSupabaseEnv } from "@/lib/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const ALLOWED_REASONS = new Set(["inactive", "no_profile", "logged_out"]);

async function handleLogout(request: NextRequest) {
  if (hasPublicSupabaseEnv()) {
    const supabase = await createServerSupabaseClient();
    await supabase.auth.signOut();
  }

  const loginUrl = new URL("/login", request.url);
  const reason = request.nextUrl.searchParams.get("reason");
  if (reason && ALLOWED_REASONS.has(reason)) {
    loginUrl.searchParams.set("reason", reason);
  } else {
    loginUrl.searchParams.set("reason", "logged_out");
  }

  return NextResponse.redirect(loginUrl, { status: 303 });
}

export async function GET(request: NextRequest) {
  return handleLogout(request);
}

export async function POST(request: NextRequest) {
  return handleLogout(request);
}
