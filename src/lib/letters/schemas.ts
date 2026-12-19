import { z } from "zod";

export const templateCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .min(2, "Kode surat minimal 2 karakter.")
  .max(20, "Kode surat maksimal 20 karakter.")
  .regex(
    /^[A-Z0-9][A-Z0-9-]*$/,
    "Kode surat hanya boleh berisi huruf kapital, angka, dan tanda hubung (-)."
  );

export const numberPatternSchema = z
  .string()
  .trim()
  .min(5, "Pola nomor surat minimal 5 karakter.")
  .max(60, "Pola nomor surat maksimal 60 karakter.")
  .refine(
    (val) => val.includes("{seq}"),
    "Pola nomor surat wajib mengandung {seq} sebagai nomor urut."
  );

export const placeholderFieldSchema = z.object({
  key: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z0-9_]+$/),
  label: z.string().trim().min(1, "Label field wajib diisi.").max(80),
  type: z.enum(["text", "textarea", "date"]),
  required: z.boolean(),
  source: z.enum(["input", "system"]),
  placeholder: z.string().max(140).optional(),
});

export const createLetterTemplateMetaSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Nama template minimal 2 karakter.")
    .max(120, "Nama template maksimal 120 karakter."),
  code: templateCodeSchema,
  description: z
    .string()
    .trim()
    .max(400, "Deskripsi maksimal 400 karakter.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  numberPattern: numberPatternSchema.default(
    "{seq}/{code}/{roman_month}/{year}"
  ),
});

export const updateLetterTemplateSchema = z.object({
  id: z.string().uuid("ID template tidak valid."),
  name: z
    .string()
    .trim()
    .min(2, "Nama template minimal 2 karakter.")
    .max(120, "Nama template maksimal 120 karakter."),
  code: templateCodeSchema,
  description: z
    .string()
    .trim()
    .max(400, "Deskripsi maksimal 400 karakter.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  numberPattern: numberPatternSchema,
  isActive: z.boolean(),
  placeholders: z.array(placeholderFieldSchema).max(60),
});

export const letterDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal surat harus YYYY-MM-DD.");

export const letterFormInputSchema = z.object({
  letterId: z.string().uuid("ID surat tidak valid.").optional().nullable(),
  templateId: z.string().uuid("Template surat wajib dipilih."),
  letterDate: letterDateSchema,
  archiveFolderId: z
    .string()
    .uuid("ID folder arsip tidak valid.")
    .optional()
    .nullable(),
  formData: z.record(z.string(), z.string().max(2000)),
});
