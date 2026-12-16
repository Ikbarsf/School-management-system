import "server-only";

import { z } from "zod";
import { parseEncryptionKey } from "./crypto";

const googleDriveEnvSchema = z.object({
  GOOGLE_CLIENT_ID: z.string().trim().min(1, "GOOGLE_CLIENT_ID wajib diisi."),
  GOOGLE_CLIENT_SECRET: z
    .string()
    .trim()
    .min(1, "GOOGLE_CLIENT_SECRET wajib diisi."),
  GOOGLE_REDIRECT_URI: z
    .string()
    .trim()
    .url("GOOGLE_REDIRECT_URI harus berupa URL callback yang valid."),
  GOOGLE_TOKEN_ENCRYPTION_KEY: z
    .string()
    .trim()
    .min(1, "GOOGLE_TOKEN_ENCRYPTION_KEY wajib diisi.")
    .refine((value) => {
      try {
        parseEncryptionKey(value);
        return true;
      } catch {
        return false;
      }
    }, "GOOGLE_TOKEN_ENCRYPTION_KEY harus berupa 64 karakter hex (32 byte)."),
});

export interface GoogleDriveEnvStatus {
  isConfigured: boolean;
  hasClientId: boolean;
  hasClientSecret: boolean;
  hasRedirectUri: boolean;
  hasValidEncryptionKey: boolean;
  redirectUriPreview: string | null;
}

export function getGoogleDriveEnvStatus(): GoogleDriveEnvStatus {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
  const redirectUri = process.env.GOOGLE_REDIRECT_URI?.trim() ?? "";
  const encryptionKey = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY?.trim() ?? "";

  let hasValidEncryptionKey = false;
  if (encryptionKey.length > 0) {
    try {
      parseEncryptionKey(encryptionKey);
      hasValidEncryptionKey = true;
    } catch {
      hasValidEncryptionKey = false;
    }
  }

  const hasRedirectUri =
    z.string().url().safeParse(redirectUri).success && redirectUri.length > 0;

  return {
    isConfigured:
      clientId.length > 0 &&
      clientSecret.length > 0 &&
      hasRedirectUri &&
      hasValidEncryptionKey,
    hasClientId: clientId.length > 0,
    hasClientSecret: clientSecret.length > 0,
    hasRedirectUri,
    hasValidEncryptionKey,
    redirectUriPreview: hasRedirectUri ? redirectUri : null,
  };
}

export function getGoogleDriveEnv() {
  const parsed = googleDriveEnvSchema.safeParse({
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI: process.env.GOOGLE_REDIRECT_URI,
    GOOGLE_TOKEN_ENCRYPTION_KEY: process.env.GOOGLE_TOKEN_ENCRYPTION_KEY,
  });

  if (!parsed.success) {
    throw new Error(
      parsed.error.issues[0]?.message ??
        "Konfigurasi environment Google Drive belum lengkap."
    );
  }

  return parsed.data;
}
