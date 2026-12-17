"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { recordAuditLog } from "@/lib/audit/service";
import { requireRole } from "@/lib/auth/session";
import {
  disconnectGoogleDrive,
  runDriveAdapterSelfTest,
  syncAllFoldersToDrive,
  type DriveSelfTestResult,
} from "@/lib/google-drive/service";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export interface SystemActionState {
  status: "idle" | "success" | "error";
  message: string | null;
}

export interface DriveTestActionState extends SystemActionState {
  testResult?: DriveSelfTestResult;
}

const schoolSettingsSchema = z.object({
  schoolName: z
    .string()
    .trim()
    .min(2, "Nama sekolah minimal 2 karakter.")
    .max(150, "Nama sekolah maksimal 150 karakter."),
  schoolAddress: z
    .string()
    .trim()
    .max(400, "Alamat sekolah maksimal 400 karakter."),
  schoolPhone: z
    .string()
    .trim()
    .max(40, "Nomor telepon maksimal 40 karakter.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export async function updateSchoolSettingsAction(
  _prevState: SystemActionState,
  formData: FormData
): Promise<SystemActionState> {
  const admin = await requireRole(["admin"]);

  const parsed = schoolSettingsSchema.safeParse({
    schoolName: formData.get("schoolName"),
    schoolAddress: formData.get("schoolAddress") ?? "",
    schoolPhone: formData.get("schoolPhone"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message:
        parsed.error.issues[0]?.message ?? "Data profil sekolah tidak valid.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("school_settings").upsert(
    {
      singleton_key: "default",
      school_name: parsed.data.schoolName,
      school_address: parsed.data.schoolAddress,
      school_phone: parsed.data.schoolPhone,
    },
    { onConflict: "singleton_key" }
  );

  if (error) {
    return {
      status: "error",
      message: "Gagal menyimpan pengaturan profil sekolah.",
    };
  }

  await recordAuditLog({
    actorId: admin.id,
    actorName: admin.full_name,
    actorRole: admin.role,
    action: "school_settings.update",
    entityType: "school_settings",
    entityId: "default",
    metadata: { schoolName: parsed.data.schoolName },
  });

  revalidatePath("/pengaturan/sistem");

  return {
    status: "success",
    message: "Profil sekolah berhasil diperbarui.",
  };
}

export async function disconnectGoogleDriveAction(): Promise<SystemActionState> {
  const admin = await requireRole(["admin"]);

  try {
    await disconnectGoogleDrive();
    await recordAuditLog({
      actorId: admin.id,
      actorName: admin.full_name,
      actorRole: admin.role,
      action: "drive.disconnect",
      entityType: "drive_integration",
      entityId: "google_drive",
    });
    revalidatePath("/pengaturan/sistem");
    revalidatePath("/dashboard");
    return {
      status: "success",
      message:
        "Koneksi Google Drive berhasil diputuskan. Berkas yang sudah ada di Drive tidak dihapus.",
    };
  } catch (err) {
    return {
      status: "error",
      message:
        err instanceof Error
          ? err.message
          : "Gagal memutuskan koneksi Google Drive.",
    };
  }
}

export async function testGoogleDriveConnectionAction(): Promise<DriveTestActionState> {
  const admin = await requireRole(["admin"]);

  const result = await runDriveAdapterSelfTest();
  await recordAuditLog({
    actorId: admin.id,
    actorName: admin.full_name,
    actorRole: admin.role,
    action: "drive.self_test",
    entityType: "drive_integration",
    entityId: "google_drive",
    metadata: { success: result.success },
  });
  revalidatePath("/pengaturan/sistem");
  revalidatePath("/dashboard");

  if (result.success) {
    return {
      status: "success",
      message:
        "Seluruh tahap uji Google Drive (token, subfolder, upload private, metadata, unduh, dan cleanup) berhasil.",
      testResult: result,
    };
  }

  return {
    status: "error",
    message:
      result.errorMessage ??
      "Pengujian adapter Google Drive gagal. Periksa status koneksi.",
    testResult: result,
  };
}

export async function syncFoldersToDriveAction(): Promise<SystemActionState> {
  const admin = await requireRole(["admin"]);

  try {
    const { syncedCount, totalActiveCount } = await syncAllFoldersToDrive();
    await recordAuditLog({
      actorId: admin.id,
      actorName: admin.full_name,
      actorRole: admin.role,
      action: "drive.sync_folders",
      entityType: "drive_integration",
      entityId: "google_drive",
      metadata: { syncedCount, totalActiveCount },
    });
    revalidatePath("/pengaturan/sistem");
    revalidatePath("/dokumen");

    return {
      status: "success",
      message:
        syncedCount === 0
          ? `Seluruh ${totalActiveCount} folder aktif sudah tersinkron dengan Google Drive.`
          : `Berhasil menyinkronkan ${syncedCount} folder baru ke Google Drive (total ${totalActiveCount} folder aktif).`,
    };
  } catch (err) {
    revalidatePath("/pengaturan/sistem");
    return {
      status: "error",
      message:
        err instanceof Error
          ? err.message
          : "Gagal menyinkronkan folder ke Google Drive.",
    };
  }
}
