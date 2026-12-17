import {
  ALLOWED_DOCUMENT_EXTENSIONS,
  ALLOWED_EXTENSION_TO_MIME,
  getMaxDocumentSizeBytes,
  type AllowedDocumentExtension,
} from "./config";

export class DocumentValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocumentValidationError";
  }
}

export interface ValidatedDocumentInput {
  displayName: string;
  sanitizedOriginalFilename: string;
  extension: AllowedDocumentExtension;
  canonicalMimeType: string;
  sizeBytes: number;
}

const ALLOWED_EXTENSION_SET = new Set<string>(ALLOWED_DOCUMENT_EXTENSIONS);

const FORBIDDEN_DECLARED_MIMES = new Set<string>([
  "text/html",
  "application/javascript",
  "text/javascript",
  "application/x-msdownload",
  "application/x-dosexec",
  "application/x-sh",
  "image/svg+xml",
]);

export function sanitizeFileName(rawName: string): string {
  const base = rawName.split(/[/\\]/).pop() ?? "";
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[<>:"|?*]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "");

  if (!cleaned) return "";
  if (cleaned.length <= 180) return cleaned;

  const dotIdx = cleaned.lastIndexOf(".");
  if (dotIdx > 0 && cleaned.length - dotIdx <= 10) {
    const ext = cleaned.slice(dotIdx);
    const stem = cleaned.slice(0, 180 - ext.length).trim();
    return `${stem}${ext}`;
  }

  return cleaned.slice(0, 180).trim();
}

export function sanitizeDocumentDisplayName(
  rawDisplayName: string | null | undefined,
  fallbackFilename: string
): string {
  const candidate =
    typeof rawDisplayName === "string"
      ? rawDisplayName
          .replace(/[\u0000-\u001f\u007f]/g, "")
          .replace(/\s+/g, " ")
          .trim()
      : "";

  const chosen = candidate.length > 0 ? candidate : fallbackFilename;
  return chosen.slice(0, 180);
}

export function extractFileExtension(filename: string): string {
  const dotIdx = filename.lastIndexOf(".");
  if (dotIdx <= 0 || dotIdx === filename.length - 1) {
    return "";
  }
  return filename.slice(dotIdx + 1).toLowerCase();
}

function startsWithBytes(
  bytes: Uint8Array,
  prefix: readonly number[]
): boolean {
  if (bytes.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i += 1) {
    if (bytes[i] !== prefix[i]) return false;
  }
  return true;
}

function containsAsciiNeedle(bytes: Uint8Array, needle: string): boolean {
  const target = new TextEncoder().encode(needle);
  if (bytes.length < target.length) return false;

  // Batasi pemindaian agar tetap ringan pada file hingga 20 MB (ZIP entries di awal & central dir di akhir)
  const limit = Math.min(bytes.length, 512 * 1024);
  for (let i = 0; i <= limit - target.length; i += 1) {
    let match = true;
    for (let j = 0; j < target.length; j += 1) {
      if (bytes[i + j] !== target[j]) {
        match = false;
        break;
      }
    }
    if (match) return true;
  }

  if (bytes.length > limit) {
    const tailStart = Math.max(0, bytes.length - 512 * 1024);
    for (let i = tailStart; i <= bytes.length - target.length; i += 1) {
      let match = true;
      for (let j = 0; j < target.length; j += 1) {
        if (bytes[i + j] !== target[j]) {
          match = false;
          break;
        }
      }
      if (match) return true;
    }
  }

  return false;
}

export function verifyMagicBytesForExtension(
  bytes: Uint8Array,
  extension: AllowedDocumentExtension
): boolean {
  if (bytes.length === 0) return false;

  switch (extension) {
    case "pdf":
      // %PDF-
      return startsWithBytes(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d]);

    case "png":
      // PNG signature
      return startsWithBytes(
        bytes,
        [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
      );

    case "jpg":
    case "jpeg":
      // JPEG SOI marker
      return startsWithBytes(bytes, [0xff, 0xd8, 0xff]);

    case "docx":
    case "xlsx":
    case "pptx": {
      const isZip =
        startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04]) ||
        startsWithBytes(bytes, [0x50, 0x4b, 0x05, 0x06]) ||
        startsWithBytes(bytes, [0x50, 0x4b, 0x07, 0x08]);
      if (!isZip) return false;

      const folderMarker =
        extension === "docx" ? "word/" : extension === "xlsx" ? "xl/" : "ppt/";

      return (
        containsAsciiNeedle(bytes, folderMarker) &&
        containsAsciiNeedle(bytes, "[Content_Types].xml")
      );
    }
  }
}

export function validateUploadedDocument({
  fileName,
  declaredMimeType,
  bytes,
  displayName,
  maxSizeBytes = getMaxDocumentSizeBytes(),
}: {
  fileName: string;
  declaredMimeType?: string | null;
  bytes: Uint8Array;
  displayName?: string | null;
  maxSizeBytes?: number;
}): ValidatedDocumentInput {
  const sanitizedOriginalFilename = sanitizeFileName(fileName);
  if (!sanitizedOriginalFilename) {
    throw new DocumentValidationError("Nama berkas tidak valid.");
  }

  if (bytes.length === 0) {
    throw new DocumentValidationError("Berkas tidak boleh kosong (0 byte).");
  }

  if (bytes.length > maxSizeBytes) {
    const maxMb = Math.round((maxSizeBytes / (1024 * 1024)) * 10) / 10;
    throw new DocumentValidationError(
      `Ukuran berkas melebihi batas maksimal ${maxMb} MB.`
    );
  }

  const ext = extractFileExtension(sanitizedOriginalFilename);
  if (!ext || !ALLOWED_EXTENSION_SET.has(ext)) {
    throw new DocumentValidationError(
      "Format berkas tidak diizinkan. Gunakan PDF, DOCX, XLSX, PPTX, JPG, JPEG, atau PNG."
    );
  }

  const allowedExt = ext as AllowedDocumentExtension;
  const canonicalMimeType = ALLOWED_EXTENSION_TO_MIME[allowedExt];

  const normalizedDeclared = (declaredMimeType ?? "").trim().toLowerCase();
  if (normalizedDeclared && normalizedDeclared !== "application/octet-stream") {
    if (FORBIDDEN_DECLARED_MIMES.has(normalizedDeclared)) {
      throw new DocumentValidationError(
        "Tipe berkas ditolak oleh kebijakan keamanan."
      );
    }

    const compatibleMimes = new Set<string>([canonicalMimeType]);
    if (allowedExt === "jpg" || allowedExt === "jpeg") {
      compatibleMimes.add("image/pjpeg");
    }
    if (!compatibleMimes.has(normalizedDeclared)) {
      throw new DocumentValidationError(
        `Tipe MIME berkas (${normalizedDeclared}) tidak sesuai dengan ekstensi .${allowedExt}.`
      );
    }
  }

  if (!verifyMagicBytesForExtension(bytes, allowedExt)) {
    throw new DocumentValidationError(
      `Isi berkas tidak sesuai dengan format .${allowedExt} yang valid atau berkas rusak.`
    );
  }

  const resolvedDisplayName = sanitizeDocumentDisplayName(
    displayName,
    sanitizedOriginalFilename
  );

  return {
    displayName: resolvedDisplayName,
    sanitizedOriginalFilename,
    extension: allowedExt,
    canonicalMimeType,
    sizeBytes: bytes.length,
  };
}
