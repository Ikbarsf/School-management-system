export const GOOGLE_DRIVE_MIN_SCOPE =
  "https://www.googleapis.com/auth/drive.file";

const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_DRIVE_ABOUT_ENDPOINT =
  "https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)";

export class GoogleDriveReconnectRequiredError extends Error {
  constructor(
    message = "Token Google Drive sudah dicabut atau kedaluwarsa. Hubungkan ulang akun Google Drive."
  ) {
    super(message);
    this.name = "GoogleDriveReconnectRequiredError";
  }
}

export class GoogleDriveOAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GoogleDriveOAuthError";
  }
}

export interface GoogleTokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  token_type: string;
}

export function buildGoogleDriveAuthUrl({
  clientId,
  redirectUri,
  state,
}: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: GOOGLE_DRIVE_MIN_SCOPE,
    access_type: "offline",
    include_granted_scopes: "true",
    prompt: "consent",
    state,
  });

  return `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`;
}

export async function exchangeCodeForTokens({
  code,
  clientId,
  clientSecret,
  redirectUri,
  fetchImpl = fetch,
}: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  fetchImpl?: typeof fetch;
}): Promise<GoogleTokenResponse> {
  const body = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });

  const res = await fetchImpl(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    cache: "no-store",
  });

  const json = (await res.json().catch(() => ({}))) as {
    error?: string;
    error_description?: string;
  } & Partial<GoogleTokenResponse>;

  if (!res.ok || !json.access_token) {
    const codeName = json.error ?? "token_exchange_failed";
    throw new GoogleDriveOAuthError(
      `Gagal menukar authorization code dengan Google (${codeName}).`
    );
  }

  return json as GoogleTokenResponse;
}

export async function refreshAccessToken({
  refreshToken,
  clientId,
  clientSecret,
  fetchImpl = fetch,
}: {
  refreshToken: string;
  clientId: string;
  clientSecret: string;
  fetchImpl?: typeof fetch;
}): Promise<GoogleTokenResponse> {
  const body = new URLSearchParams({
    refresh_token: refreshToken,
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "refresh_token",
  });

  const res = await fetchImpl(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    cache: "no-store",
  });

  const json = (await res.json().catch(() => ({}))) as {
    error?: string;
  } & Partial<GoogleTokenResponse>;

  if (!res.ok || !json.access_token) {
    if (json.error === "invalid_grant") {
      throw new GoogleDriveReconnectRequiredError();
    }
    throw new GoogleDriveOAuthError(
      `Gagal memperbarui access token Google Drive (${json.error ?? res.status}).`
    );
  }

  return json as GoogleTokenResponse;
}

export async function getDriveAccountEmail({
  accessToken,
  fetchImpl = fetch,
}: {
  accessToken: string;
  fetchImpl?: typeof fetch;
}): Promise<{ email: string; displayName: string | null }> {
  const res = await fetchImpl(GOOGLE_DRIVE_ABOUT_ENDPOINT, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  if (!res.ok) {
    throw new GoogleDriveOAuthError(
      `Gagal membaca identitas akun Google Drive (${res.status}).`
    );
  }

  const json = (await res.json()) as {
    user?: { emailAddress?: string; displayName?: string };
  };

  const email = json.user?.emailAddress?.trim();
  if (!email) {
    throw new GoogleDriveOAuthError(
      "Alamat email akun Google Drive tidak ditemukan pada respons API."
    );
  }

  return {
    email,
    displayName: json.user?.displayName ?? null,
  };
}
