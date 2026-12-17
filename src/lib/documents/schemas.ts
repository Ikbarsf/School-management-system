import { z } from "zod";

export const renameDocumentSchema = z.object({
  documentId: z.string().uuid("ID dokumen tidak valid."),
  name: z
    .string()
    .trim()
    .min(1, "Nama dokumen wajib diisi.")
    .max(180, "Nama dokumen maksimal 180 karakter.")
    .refine(
      (v) => !v.includes("/") && !v.includes("\\"),
      "Nama dokumen tidak boleh mengandung karakter '/' atau '\\'."
    ),
  description: z
    .string()
    .trim()
    .max(500, "Deskripsi dokumen maksimal 500 karakter.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const moveDocumentSchema = z.object({
  documentId: z.string().uuid("ID dokumen tidak valid."),
  targetFolderId: z.string().uuid("ID folder tujuan tidak valid."),
});
