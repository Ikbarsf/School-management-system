import "server-only";

import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type {
  DriveIntegrationStatus,
  FolderRecord,
  SchoolSettingsRecord,
} from "@/types/database";
import { decryptSecret, encryptSecret } from "./crypto";
import {
  createDriveFolder,
  deleteDriveFile,
  downloadDriveFile,
  ensureAppRootFolder,
  getDriveFileMetadata,
  uploadDriveFile,
} from "./drive-api";
import { getGoogleDriveEnv } from "./env";
import { GoogleDriveReconnectRequiredError, refreshAccessToken } from "./oauth";

export interface DriveIntegrationSummary {
  status: DriveIntegrationStatus;
  connectedEmail: string | null;
  rootFolderId: string | null;
  lastError: string | null;
  connectedAt: string | null;
  updatedAt: string | null;
}

export interface DriveSelfTestStep {
  label: string;
  passed: boolean;
  detail: string;
}

export interface DriveSelfTestResult {
  success: boolean;
  steps: DriveSelfTestStep[];
  errorMessage?: string;
}

export async function getSchoolSettings(): Promise<{
  settings: SchoolSettingsRecord | null;
  error: string | null;
}> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("school_settings")
    .select("*")
    .eq("singleton_key", "default")
    .maybeSingle();

  if (error) {
    return {
      settings: null,
      error:
        "Gagal memuat profil sekolah. Pastikan migrasi database Fase 3 sudah dijalankan.",
    };
  }

  return { settings: data, error: null };
}

export async function getDriveIntegrationSummary(): Promise<{
  summary: DriveIntegrationSummary;
  error: string | null;
}> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return {
      summary: {
        status: "disconnected",
        connectedEmail: null,
        rootFolderId: null,
        lastError: null,
        connectedAt: null,
        updatedAt: null,
      },
      error: "SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi pada server.",
    };
  }

  const admin = createAdminSupabaseClient();
  const { data, error } = await admin
    .from("drive_integrations")
    .select(
      "status, connected_email, root_folder_id, last_error, connected_at, updated_at"
    )
    .eq("provider", "google_drive")
    .maybeSingle();

  if (error) {
    return {
      summary: {
        status: "disconnected",
        connectedEmail: null,
        rootFolderId: null,
        lastError: null,
        connectedAt: null,
        updatedAt: null,
      },
      error:
        "Tabel drive_integrations belum tersedia. Jalankan migrasi SQL Fase 3 terlebih dahulu.",
    };
  }

  if (!data) {
    return {
      summary: {
        status: "disconnected",
        connectedEmail: null,
        rootFolderId: null,
        lastError: null,
        connectedAt: null,
        updatedAt: null,
      },
      error: null,
    };
  }

  return {
    summary: {
      status: data.status,
      connectedEmail: data.connected_email,
      rootFolderId: data.root_folder_id,
      lastError: data.last_error,
      connectedAt: data.connected_at,
      updatedAt: data.updated_at,
    },
    error: null,
  };
}

export async function saveGoogleDriveConnection({
  connectedBy,
  email,
  refreshToken,
  accessToken,
}: {
  connectedBy: string;
  email: string;
  refreshToken?: string;
  accessToken: string;
}): Promise<{ rootFolderId: string }> {
  const env = getGoogleDriveEnv();
  const admin = createAdminSupabaseClient();

  const { data: existing } = await admin
    .from("drive_integrations")
    .select(
      "id, root_folder_id, connected_email, encrypted_refresh_token, token_iv, token_auth_tag"
    )
    .eq("provider", "google_drive")
    .maybeSingle();

  let encryptedPayload: {
    ciphertext: string;
    iv: string;
    authTag: string;
  };

  if (refreshToken) {
    encryptedPayload = encryptSecret(
      refreshToken,
      env.GOOGLE_TOKEN_ENCRYPTION_KEY
    );
  } else if (
    existing?.encrypted_refresh_token &&
    existing.token_iv &&
    existing.token_auth_tag &&
    existing.connected_email === email
  ) {
    encryptedPayload = {
      ciphertext: existing.encrypted_refresh_token,
      iv: existing.token_iv,
      authTag: existing.token_auth_tag,
    };
  } else {
    throw new Error(
      "Google tidak mengembalikan refresh token. Cabut akses aplikasi di akun Google lalu hubungkan ulang."
    );
  }

  const sameAccount = existing?.connected_email === email;
  const rootFolder = await ensureAppRootFolder({
    accessToken,
    existingRootFolderId: sameAccount ? existing?.root_folder_id : null,
  });

  const nowIso = new Date().toISOString();

  if (existing) {
    const { error } = await admin
      .from("drive_integrations")
      .update({
        connected_email: email,
        root_folder_id: rootFolder.id,
        status: "connected",
        encrypted_refresh_token: encryptedPayload.ciphertext,
        token_iv: encryptedPayload.iv,
        token_auth_tag: encryptedPayload.authTag,
        last_error: null,
        connected_by: connectedBy,
        connected_at: nowIso,
      })
      .eq("id", existing.id);

    if (error) {
      throw new Error("Gagal menyimpan konfigurasi koneksi Google Drive.");
    }
  } else {
    const { error } = await admin.from("drive_integrations").insert({
      provider: "google_drive",
      connected_email: email,
      root_folder_id: rootFolder.id,
      status: "connected",
      encrypted_refresh_token: encryptedPayload.ciphertext,
      token_iv: encryptedPayload.iv,
      token_auth_tag: encryptedPayload.authTag,
      last_error: null,
      connected_by: connectedBy,
      connected_at: nowIso,
    });

    if (error) {
      throw new Error("Gagal menyimpan koneksi Google Drive baru.");
    }
  }

  return { rootFolderId: rootFolder.id };
}

export async function disconnectGoogleDrive(): Promise<void> {
  const admin = createAdminSupabaseClient();
  const { data: existing } = await admin
    .from("drive_integrations")
    .select("id")
    .eq("provider", "google_drive")
    .maybeSingle();

  if (!existing) return;

  const { error } = await admin
    .from("drive_integrations")
    .update({
      status: "disconnected",
      connected_email: null,
      encrypted_refresh_token: null,
      token_iv: null,
      token_auth_tag: null,
      last_error: null,
      connected_at: null,
    })
    .eq("id", existing.id);

  if (error) {
    throw new Error("Gagal memutuskan koneksi Google Drive.");
  }
}

export async function getAuthorizedDriveContext(): Promise<{
  accessToken: string;
  rootFolderId: string;
  connectedEmail: string;
}> {
  const env = getGoogleDriveEnv();
  const admin = createAdminSupabaseClient();

  const { data: integration, error } = await admin
    .from("drive_integrations")
    .select("*")
    .eq("provider", "google_drive")
    .maybeSingle();

  if (error || !integration) {
    throw new Error("Integrasi Google Drive belum dihubungkan.");
  }

  if (
    integration.status === "disconnected" ||
    !integration.encrypted_refresh_token ||
    !integration.token_iv ||
    !integration.token_auth_tag
  ) {
    throw new GoogleDriveReconnectRequiredError(
      "Google Drive belum terhubung. Silakan hubungkan melalui menu Pengaturan & Drive."
    );
  }

  let refreshToken: string;
  try {
    refreshToken = decryptSecret(
      {
        ciphertext: integration.encrypted_refresh_token,
        iv: integration.token_iv,
        authTag: integration.token_auth_tag,
      },
      env.GOOGLE_TOKEN_ENCRYPTION_KEY
    );
  } catch {
    await admin
      .from("drive_integrations")
      .update({
        status: "needs_reconnect",
        last_error:
          "Token terenkripsi tidak dapat didekripsi. Hubungkan ulang Google Drive.",
      })
      .eq("id", integration.id);

    throw new GoogleDriveReconnectRequiredError(
      "Token tersimpan tidak valid untuk kunci enkripsi saat ini. Hubungkan ulang Google Drive."
    );
  }

  try {
    const tokenRes = await refreshAccessToken({
      refreshToken,
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
    });

    const rootFolder = await ensureAppRootFolder({
      accessToken: tokenRes.access_token,
      existingRootFolderId: integration.root_folder_id,
    });

    const updates: {
      status?: "connected";
      last_error?: null;
      root_folder_id?: string;
    } = {};

    if (integration.status !== "connected" || integration.last_error) {
      updates.status = "connected";
      updates.last_error = null;
    }
    if (rootFolder.id !== integration.root_folder_id) {
      updates.root_folder_id = rootFolder.id;
    }

    if (Object.keys(updates).length > 0) {
      await admin
        .from("drive_integrations")
        .update(updates)
        .eq("id", integration.id);
    }

    return {
      accessToken: tokenRes.access_token,
      rootFolderId: rootFolder.id,
      connectedEmail: integration.connected_email ?? "",
    };
  } catch (err) {
    if (err instanceof GoogleDriveReconnectRequiredError) {
      await admin
        .from("drive_integrations")
        .update({
          status: "needs_reconnect",
          last_error: err.message,
        })
        .eq("id", integration.id);
    }
    throw err;
  }
}

export async function ensureAppFolderSyncedToDrive(
  folderId: string
): Promise<string> {
  const { accessToken, rootFolderId } = await getAuthorizedDriveContext();
  const admin = createAdminSupabaseClient();

  const { data: allFolders, error } = await admin
    .from("folders")
    .select("*")
    .order("created_at", { ascending: true });

  if (error || !allFolders) {
    throw new Error("Gagal membaca daftar folder sekolah dari database.");
  }

  const byId = new Map<string, FolderRecord>(allFolders.map((f) => [f.id, f]));

  const ensureChain = async (targetId: string): Promise<string> => {
    const folder = byId.get(targetId);
    if (!folder) {
      throw new Error("Folder sekolah tidak ditemukan.");
    }

    if (folder.drive_folder_id) {
      const existingMeta = await getDriveFileMetadata({
        accessToken,
        driveFileId: folder.drive_folder_id,
      });
      if (existingMeta && !existingMeta.trashed) {
        return existingMeta.id;
      }
    }

    const parentDriveId = folder.parent_id
      ? await ensureChain(folder.parent_id)
      : rootFolderId;

    const created = await createDriveFolder({
      accessToken,
      name: folder.name,
      parentDriveFolderId: parentDriveId,
    });

    await admin
      .from("folders")
      .update({ drive_folder_id: created.id })
      .eq("id", folder.id);

    folder.drive_folder_id = created.id;
    return created.id;
  };

  return ensureChain(folderId);
}

export async function syncAllFoldersToDrive(): Promise<{
  syncedCount: number;
  totalActiveCount: number;
}> {
  const { accessToken, rootFolderId } = await getAuthorizedDriveContext();
  const admin = createAdminSupabaseClient();

  const { data: allFolders, error } = await admin
    .from("folders")
    .select("*")
    .eq("is_archived", false)
    .order("created_at", { ascending: true });

  if (error || !allFolders) {
    throw new Error("Gagal memuat daftar folder aktif untuk sinkronisasi.");
  }

  const byId = new Map<string, FolderRecord>(allFolders.map((f) => [f.id, f]));
  let syncedCount = 0;

  const ensureChain = async (targetId: string): Promise<string> => {
    const folder = byId.get(targetId);
    if (!folder) {
      return rootFolderId;
    }

    if (folder.drive_folder_id) {
      return folder.drive_folder_id;
    }

    const parentDriveId = folder.parent_id
      ? await ensureChain(folder.parent_id)
      : rootFolderId;

    const created = await createDriveFolder({
      accessToken,
      name: folder.name,
      parentDriveFolderId: parentDriveId,
    });

    const { error: updateErr } = await admin
      .from("folders")
      .update({ drive_folder_id: created.id })
      .eq("id", folder.id);

    if (updateErr) {
      await deleteDriveFile({ accessToken, driveFileId: created.id }).catch(
        () => undefined
      );
      throw new Error(
        `Gagal menyimpan drive_folder_id untuk "${folder.name}".`
      );
    }

    folder.drive_folder_id = created.id;
    syncedCount += 1;
    return created.id;
  };

  for (const folder of allFolders) {
    if (!folder.drive_folder_id) {
      await ensureChain(folder.id);
    }
  }

  return {
    syncedCount,
    totalActiveCount: allFolders.length,
  };
}

export async function countUnsyncedFolders(): Promise<number> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return 0;
  const admin = createAdminSupabaseClient();
  const { count, error } = await admin
    .from("folders")
    .select("id", { count: "exact", head: true })
    .eq("is_archived", false)
    .is("drive_folder_id", null);

  if (error) return 0;
  return count ?? 0;
}

export async function runDriveAdapterSelfTest(): Promise<DriveSelfTestResult> {
  const steps: DriveSelfTestStep[] = [];
  let createdFolderId: string | null = null;
  let createdFileId: string | null = null;
  let activeAccessToken: string | null = null;

  try {
    const { accessToken, rootFolderId, connectedEmail } =
      await getAuthorizedDriveContext();
    activeAccessToken = accessToken;

    steps.push({
      label: "Token & Root Folder",
      passed: true,
      detail: `Refresh token berhasil didekripsi dan diverifikasi untuk ${connectedEmail} (Root ID: ${rootFolderId}).`,
    });

    const testFolder = await createDriveFolder({
      accessToken,
      name: `_uji-koneksi-${Date.now()}`,
      parentDriveFolderId: rootFolderId,
    });
    createdFolderId = testFolder.id;

    steps.push({
      label: "Buat Subfolder Uji",
      passed: true,
      detail: `Subfolder uji berhasil dibuat di bawah root aplikasi (ID: ${testFolder.id}).`,
    });

    const sampleText = `Uji integrasi Google Drive Sekolah (${new Date().toISOString()})`;
    const uploaded = await uploadDriveFile({
      accessToken,
      name: "uji-koneksi.txt",
      mimeType: "text/plain",
      content: new TextEncoder().encode(sampleText),
      parentDriveFolderId: testFolder.id,
    });
    createdFileId = uploaded.id;

    steps.push({
      label: "Upload File Private",
      passed: true,
      detail: `Berkas uji berhasil diunggah secara private (ID: ${uploaded.id}).`,
    });

    const metadata = await getDriveFileMetadata({
      accessToken,
      driveFileId: uploaded.id,
    });
    if (!metadata || metadata.name !== "uji-koneksi.txt") {
      throw new Error("Metadata berkas uji tidak sesuai setelah upload.");
    }

    steps.push({
      label: "Ambil Metadata Berkas",
      passed: true,
      detail: `Metadata terbaca: ${metadata.name} (${metadata.mimeType}).`,
    });

    const downloadRes = await downloadDriveFile({
      accessToken,
      driveFileId: uploaded.id,
    });
    const downloadedText = await downloadRes.text();
    if (downloadedText !== sampleText) {
      throw new Error("Isi berkas hasil unduh tidak cocok dengan berkas asli.");
    }

    steps.push({
      label: "Unduh & Verifikasi Isi",
      passed: true,
      detail: "Berkas uji berhasil diunduh melalui server dan isinya identik.",
    });

    await deleteDriveFile({ accessToken, driveFileId: uploaded.id });
    createdFileId = null;
    await deleteDriveFile({ accessToken, driveFileId: testFolder.id });
    createdFolderId = null;

    steps.push({
      label: "Bersihkan Berkas & Folder Uji",
      passed: true,
      detail:
        "Berkas dan folder uji sementara telah dihapus dari Google Drive.",
    });

    return { success: true, steps };
  } catch (err) {
    if (activeAccessToken) {
      if (createdFileId) {
        await deleteDriveFile({
          accessToken: activeAccessToken,
          driveFileId: createdFileId,
        }).catch(() => undefined);
      }
      if (createdFolderId) {
        await deleteDriveFile({
          accessToken: activeAccessToken,
          driveFileId: createdFolderId,
        }).catch(() => undefined);
      }
    }

    const message =
      err instanceof Error
        ? err.message
        : "Terjadi kesalahan saat menguji Google Drive.";

    return {
      success: false,
      steps,
      errorMessage: message,
    };
  }
}
