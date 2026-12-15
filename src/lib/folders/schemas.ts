import { z } from "zod";
import { APP_ROLES } from "@/types/database";

export const createCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Nama kategori minimal 2 karakter.")
    .max(80, "Nama kategori maksimal 80 karakter."),
  description: z
    .string()
    .trim()
    .max(300, "Deskripsi kategori maksimal 300 karakter.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const updateCategorySchema = createCategorySchema.extend({
  categoryId: z.string().uuid("ID kategori tidak valid."),
  isActive: z.boolean(),
});

export const createFolderSchema = z.object({
  parentId: z
    .string()
    .uuid("ID folder induk tidak valid.")
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  categoryId: z
    .string()
    .uuid("ID kategori tidak valid.")
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  name: z
    .string()
    .trim()
    .min(1, "Nama folder wajib diisi.")
    .max(120, "Nama folder maksimal 120 karakter.")
    .refine(
      (v) => !v.includes("/") && !v.includes("\\"),
      "Nama folder tidak boleh mengandung karakter '/' atau '\\'."
    ),
  description: z
    .string()
    .trim()
    .max(400, "Deskripsi folder maksimal 400 karakter.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const updateFolderSchema = z.object({
  folderId: z.string().uuid("ID folder tidak valid."),
  categoryId: z
    .string()
    .uuid("ID kategori tidak valid.")
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  name: z
    .string()
    .trim()
    .min(1, "Nama folder wajib diisi.")
    .max(120, "Nama folder maksimal 120 karakter.")
    .refine(
      (v) => !v.includes("/") && !v.includes("\\"),
      "Nama folder tidak boleh mengandung karakter '/' atau '\\'."
    ),
  description: z
    .string()
    .trim()
    .max(400, "Deskripsi folder maksimal 400 karakter.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const upsertFolderPermissionSchema = z
  .object({
    folderId: z.string().uuid("ID folder tidak valid."),
    principalType: z.enum(["role", "user"], {
      message: "Tipe penerima izin harus role atau user.",
    }),
    principalRole: z.enum(APP_ROLES).nullable().optional(),
    principalUserId: z.string().uuid().nullable().optional(),
    canView: z.boolean(),
    canDownload: z.boolean(),
    canUpload: z.boolean(),
    canManage: z.boolean(),
  })
  .superRefine((data, ctx) => {
    if (data.principalType === "role" && !data.principalRole) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Pilih role penerima izin.",
        path: ["principalRole"],
      });
    }
    if (data.principalType === "user" && !data.principalUserId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Pilih pengguna penerima izin.",
        path: ["principalUserId"],
      });
    }
  })
  .transform((data) => {
    const canManage = data.canManage;
    return {
      ...data,
      principalRole:
        data.principalType === "role" ? (data.principalRole ?? null) : null,
      principalUserId:
        data.principalType === "user" ? (data.principalUserId ?? null) : null,
      canView: canManage ? true : data.canView,
      canDownload: canManage ? true : data.canDownload,
      canUpload: canManage ? true : data.canUpload,
    };
  });
