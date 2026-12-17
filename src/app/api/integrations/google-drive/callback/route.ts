import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { recordAuditLog } from "@/lib/audit/service";
import { resolveCurrentSession } from "@/lib/auth/session";
import {
  getGoogleDriveEnv,
  getGoogleDriveEnvStatus,
} from "@/lib/google-drive/env";
import {
  exchangeCodeForTokens,
  getDriveAccountEmail,
} from "@/lib/google-drive/oauth";
import { saveGoogleDriveConnection } from "@/lib/google-drive/service";

const OAUTH_STATE_COOKIE = "gdrive_oauth_state";

function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function redirectWithStatus(request: NextRequest, statusParam: string) {
  const response = NextResponse.redirect(
    new URL(`/pengaturan/sistem?drive=${statusParam}`, request.url)
  );
  response.cookies.delete(OAUTH_STATE_COOKIE);
  return response;
}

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
    return redirectWithStatus(request, "missing_env");
  }

  const searchParams = request.nextUrl.searchParams;
  const oauthError = searchParams.get("error");
  if (oauthError) {
    return redirectWithStatus(
      request,
      oauthError === "access_denied" ? "cancelled" : "oauth_failed"
    );
  }

  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const expectedState = request.cookies.get(OAUTH_STATE_COOKIE)?.value;

  if (
    !code ||
    !state ||
    !expectedState ||
    !safeCompareStrings(state, expectedState)
  ) {
    return redirectWithStatus(request, "invalid_state");
  }

  try {
    const env = getGoogleDriveEnv();
    const tokens = await exchangeCodeForTokens({
      code,
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      redirectUri: env.GOOGLE_REDIRECT_URI,
    });

    const account = await getDriveAccountEmail({
      accessToken: tokens.access_token,
    });

    const { rootFolderId } = await saveGoogleDriveConnection({
      connectedBy: session.profile.id,
      email: account.email,
      refreshToken: tokens.refresh_token,
      accessToken: tokens.access_token,
    });

    await recordAuditLog({
      actorId: session.profile.id,
      actorName: session.profile.full_name,
      actorRole: session.profile.role,
      action: "drive.connect",
      entityType: "drive_integration",
      entityId: "google_drive",
      metadata: {
        connectedEmail: account.email,
        rootFolderId,
      },
    });

    return redirectWithStatus(request, "connected");
  } catch (err) {
    console.error(
      "[google-drive-callback]",
      err instanceof Error ? err.message : "OAuth callback failed"
    );
    return redirectWithStatus(request, "oauth_failed");
  }
}
