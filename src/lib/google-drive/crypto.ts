import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH_BYTES = 12;
const AUTH_TAG_LENGTH_BYTES = 16;

export interface EncryptedPayload {
  ciphertext: string;
  iv: string;
  authTag: string;
}

/**
 * Mengonversi GOOGLE_TOKEN_ENCRYPTION_KEY menjadi kunci 32-byte (AES-256).
 * Mendukung string hex 64 karakter atau base64 32-byte.
 */
export function parseEncryptionKey(rawKey: string): Buffer {
  const trimmed = rawKey.trim();
  if (!trimmed) {
    throw new Error("GOOGLE_TOKEN_ENCRYPTION_KEY belum diatur.");
  }

  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, "hex");
  }

  const base64Buf = Buffer.from(trimmed, "base64");
  if (base64Buf.length === 32) {
    return base64Buf;
  }

  throw new Error(
    "GOOGLE_TOKEN_ENCRYPTION_KEY harus berupa 64 karakter hex (32 byte) atau base64 32 byte."
  );
}

export function encryptSecret(
  plaintext: string,
  rawKey: string
): EncryptedPayload {
  if (!plaintext) {
    throw new Error("Nilai rahasia yang akan dienkripsi tidak boleh kosong.");
  }

  const key = parseEncryptionKey(rawKey);
  const iv = crypto.randomBytes(IV_LENGTH_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH_BYTES,
  });

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return {
    ciphertext: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
  };
}

export function decryptSecret(
  payload: EncryptedPayload,
  rawKey: string
): string {
  const key = parseEncryptionKey(rawKey);
  const iv = Buffer.from(payload.iv, "base64");
  const authTag = Buffer.from(payload.authTag, "base64");
  const ciphertext = Buffer.from(payload.ciphertext, "base64");

  if (iv.length !== IV_LENGTH_BYTES) {
    throw new Error("IV token terenkripsi tidak valid.");
  }
  if (authTag.length !== AUTH_TAG_LENGTH_BYTES) {
    throw new Error("Auth tag token terenkripsi tidak valid.");
  }

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH_BYTES,
  });
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}
