import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { resolveCurrentSession } from "@/lib/auth/session";
import {
  getGoogleDriveEnv,
  getGoogleDriveEnvStatus,
} from "@/lib/google-drive/env";
import { buildGoogleDriveAuthUrl } from "@/lib/google-drive/oauth";

const OAUTH_STATE_COOKIE = "gdrive_oauth_state";

export async function GET(request: NextRequest) {
  const session = await resolveCurrentSession();
  if (
    session.status === "unauthenticated" ||
    session.status === "unconfigured"
  ) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (session.status !== "authenticated" || session.profile.role !== "admin") {
    return NextResponse.redirect(new URL("/akses-ditolak", request.url));
  }

  const envStatus = getGoogleDriveEnvStatus();
  if (!envStatus.isConfigured) {
    return NextResponse.redirect(
      new URL("/pengaturan/sistem?drive=missing_env", request.url)
    );
  }

  const env = getGoogleDriveEnv();
  const state = crypto.randomBytes(32).toString("hex");
  const authUrl = buildGoogleDriveAuthUrl({
    clientId: env.GOOGLE_CLIENT_ID,
    redirectUri: env.GOOGLE_REDIRECT_URI,
    state,
  });

  const response = NextResponse.redirect(authUrl);
  response.cookies.set({
    name: OAUTH_STATE_COOKIE,
    value: state,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 10,
  });

  return response;
}
