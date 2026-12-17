export const DEFAULT_MAX_DOCUMENT_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB

export const ALLOWED_DOCUMENT_EXTENSIONS = [
  "pdf",
  "docx",
  "xlsx",
  "pptx",
  "jpg",
  "jpeg",
  "png",
] as const;

export type AllowedDocumentExtension =
  (typeof ALLOWED_DOCUMENT_EXTENSIONS)[number];

export const ALLOWED_EXTENSION_TO_MIME: Record<
  AllowedDocumentExtension,
  string
> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
};

export const PREVIEWABLE_MIME_TYPES = new Set<string>([
  "application/pdf",
  "image/jpeg",
  "image/png",
]);

export const DOCUMENT_ACCEPT_ATTRIBUTE = ALLOWED_DOCUMENT_EXTENSIONS.map(
  (ext) => `.${ext}`
).join(",");

export function getMaxDocumentSizeBytes(): number {
  const raw =
    typeof process !== "undefined"
      ? process.env.DOCUMENT_MAX_SIZE_BYTES
      : undefined;
  if (!raw) return DEFAULT_MAX_DOCUMENT_SIZE_BYTES;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_MAX_DOCUMENT_SIZE_BYTES;
  }
  return Math.floor(parsed);
}

export function getAllowedFormatsDisplay(): string {
  return ALLOWED_DOCUMENT_EXTENSIONS.map((ext) => ext.toUpperCase()).join(", ");
}
