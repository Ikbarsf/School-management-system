import { z } from "zod";
import { APP_ROLES } from "@/types/database";

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Email wajib diisi.")
    .email("Format email tidak valid."),
  password: z
    .string()
    .min(1, "Kata sandi wajib diisi.")
    .min(8, "Kata sandi minimal 8 karakter."),
});

export const createUserSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Nama lengkap minimal 2 karakter.")
    .max(120, "Nama lengkap maksimal 120 karakter."),
  email: z.string().trim().toLowerCase().email("Format email tidak valid."),
  password: z
    .string()
    .min(8, "Kata sandi minimal 8 karakter.")
    .max(72, "Kata sandi maksimal 72 karakter."),
  role: z.enum(APP_ROLES, {
    message: "Role pengguna tidak valid.",
  }),
  isActive: z.boolean().default(true),
});

export const updateUserSchema = z.object({
  userId: z.string().uuid("ID pengguna tidak valid."),
  fullName: z
    .string()
    .trim()
    .min(2, "Nama lengkap minimal 2 karakter.")
    .max(120, "Nama lengkap maksimal 120 karakter."),
  role: z.enum(APP_ROLES, {
    message: "Role pengguna tidak valid.",
  }),
  isActive: z.boolean(),
});

export function sanitizeInternalNextPath(nextPath?: string | null): string {
  if (!nextPath) return "/dashboard";
  const trimmed = nextPath.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return "/dashboard";
  }
  return trimmed;
}
