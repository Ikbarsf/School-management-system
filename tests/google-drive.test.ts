import crypto from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import {
  decryptSecret,
  encryptSecret,
  parseEncryptionKey,
} from "@/lib/google-drive/crypto";
import {
  createDriveFolder,
  deleteDriveFile,
  downloadDriveFile,
  ensureAppRootFolder,
  getDriveFileMetadata,
  uploadDriveFile,
} from "@/lib/google-drive/drive-api";
import {
  buildGoogleDriveAuthUrl,
  exchangeCodeForTokens,
  getDriveAccountEmail,
  GOOGLE_DRIVE_MIN_SCOPE,
  GoogleDriveReconnectRequiredError,
  refreshAccessToken,
} from "@/lib/google-drive/oauth";
import type { Database } from "@/types/database";

describe("Google Drive token encryption (AES-256-GCM)", () => {
  const validHexKey = crypto.randomBytes(32).toString("hex");
  const validBase64Key = crypto.randomBytes(32).toString("base64");

  it("menerima kunci 32-byte hex/base64 dan menolak kunci tidak valid", () => {
    expect(parseEncryptionKey(validHexKey)).toHaveLength(32);
    expect(parseEncryptionKey(validBase64Key)).toHaveLength(32);
    expect(() => parseEncryptionKey("")).toThrow();
    expect(() => parseEncryptionKey("kunci-pendek")).toThrow();
  });

  it("mengenkripsi dan mendekripsi refresh token serta mendeteksi manipulasi data", () => {
    const secret = "1//0gFakeRefreshTokenForUnitTestingOnly";
    const enc1 = encryptSecret(secret, validHexKey);
    const enc2 = encryptSecret(secret, validHexKey);

    expect(enc1.iv).not.toBe(enc2.iv);
    expect(enc1.ciphertext).not.toContain(secret);
    expect(decryptSecret(enc1, validHexKey)).toBe(secret);

    // Manipulasi authTag harus gagal
    const tampered = {
      ...enc1,
      authTag: crypto.randomBytes(16).toString("base64"),
    };
    expect(() => decryptSecret(tampered, validHexKey)).toThrow();

    // Kunci salah harus gagal
    expect(() => decryptSecret(enc1, validBase64Key)).toThrow();
  });
});

describe("Google Drive OAuth flow helpers", () => {
  it("membuat URL otorisasi dengan scope minimum drive.file, access_type=offline, dan state", () => {
    const urlStr = buildGoogleDriveAuthUrl({
      clientId: "client-123.apps.googleusercontent.com",
      redirectUri:
        "http://localhost:3000/api/integrations/google-drive/callback",
      state: "random-csrf-state-xyz",
    });
    const url = new URL(urlStr);

    expect(url.origin).toBe("https://accounts.google.com");
    expect(url.searchParams.get("scope")).toBe(GOOGLE_DRIVE_MIN_SCOPE);
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("include_granted_scopes")).toBe("true");
    expect(url.searchParams.get("prompt")).toBe("consent");
    expect(url.searchParams.get("state")).toBe("random-csrf-state-xyz");
  });

  it("menukar code, mengambil email akun Drive, dan mendeteksi invalid_grant saat refresh", async () => {
    const mockExchangeFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          access_token: "ya29.mock-access",
          refresh_token: "1//mock-refresh",
          expires_in: 3600,
          token_type: "Bearer",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );

    const tokens = await exchangeCodeForTokens({
      code: "auth-code",
      clientId: "cid",
      clientSecret: "csecret",
      redirectUri: "http://localhost:3000/callback",
      fetchImpl: mockExchangeFetch,
    });
    expect(tokens.access_token).toBe("ya29.mock-access");
    expect(tokens.refresh_token).toBe("1//mock-refresh");

    const mockAboutFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          user: {
            emailAddress: "drive.pusat@gmail.com",
            displayName: "Admin Sekolah",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );

    const account = await getDriveAccountEmail({
      accessToken: "ya29.mock-access",
      fetchImpl: mockAboutFetch,
    });
    expect(account.email).toBe("drive.pusat@gmail.com");

    const mockInvalidGrantFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ error: "invalid_grant" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });

    await expect(
      refreshAccessToken({
        refreshToken: "1//revoked",
        clientId: "cid",
        clientSecret: "csecret",
        fetchImpl: mockInvalidGrantFetch,
      })
    ).rejects.toBeInstanceOf(GoogleDriveReconnectRequiredError);
  });
});

describe("Google Drive storage adapter (mocked HTTP)", () => {
  it("memastikan root folder, membuat subfolder, upload private, baca metadata, unduh, dan hapus", async () => {
    const calls: { url: string; method: string }[] = [];

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";
      calls.push({ url, method });

      if (url.includes("/files/missing-root")) {
        return new Response(
          JSON.stringify({ error: { message: "Not Found" } }),
          {
            status: 404,
          }
        );
      }

      if (url.includes("/upload/drive/v3/files")) {
        return new Response(
          JSON.stringify({
            id: "file-abc",
            name: "surat-uji.txt",
            mimeType: "text/plain",
            size: "12",
            parents: ["sub-123"],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (method === "POST" && url.includes("/drive/v3/files")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          name?: string;
          parents?: string[];
        };
        return new Response(
          JSON.stringify({
            id: body.parents?.length ? "sub-123" : "root-123",
            name: body.name,
            mimeType: "application/vnd.google-apps.folder",
            parents: body.parents ?? [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (method === "GET" && url.includes("alt=media")) {
        return new Response("Halo Sekolah", { status: 200 });
      }

      if (method === "GET" && url.includes("/files/file-abc")) {
        return new Response(
          JSON.stringify({
            id: "file-abc",
            name: "surat-uji.txt",
            mimeType: "text/plain",
            size: "12",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (method === "DELETE") {
        return new Response(null, { status: 204 });
      }

      return new Response("Unexpected", { status: 500 });
    };

    const root = await ensureAppRootFolder({
      accessToken: "token",
      existingRootFolderId: "missing-root",
      fetchImpl: mockFetch,
    });
    expect(root.id).toBe("root-123");

    const sub = await createDriveFolder({
      accessToken: "token",
      name: "Kurikulum",
      parentDriveFolderId: root.id,
      fetchImpl: mockFetch,
    });
    expect(sub.id).toBe("sub-123");

    const uploaded = await uploadDriveFile({
      accessToken: "token",
      name: "surat-uji.txt",
      mimeType: "text/plain",
      content: new TextEncoder().encode("Halo Sekolah"),
      parentDriveFolderId: sub.id,
      fetchImpl: mockFetch,
    });
    expect(uploaded.id).toBe("file-abc");

    const meta = await getDriveFileMetadata({
      accessToken: "token",
      driveFileId: uploaded.id,
      fetchImpl: mockFetch,
    });
    expect(meta?.name).toBe("surat-uji.txt");

    const dl = await downloadDriveFile({
      accessToken: "token",
      driveFileId: uploaded.id,
      fetchImpl: mockFetch,
    });
    expect(await dl.text()).toBe("Halo Sekolah");

    await deleteDriveFile({
      accessToken: "token",
      driveFileId: uploaded.id,
      fetchImpl: mockFetch,
    });

    // Tidak pernah ada panggilan permissions publik ke Google Drive
    expect(calls.some((c) => c.url.includes("/permissions"))).toBe(false);
  });
});

// Integration test RLS Supabase Fase 3
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const hasLiveSupabase = Boolean(
  supabaseUrl && supabaseAnonKey && supabaseServiceRoleKey
);

describe.skipIf(!hasLiveSupabase)(
  "Supabase RLS drive_integrations & school_settings (live)",
  () => {
    const createdUserIds: string[] = [];

    const adminClient = hasLiveSupabase
      ? createClient<Database>(supabaseUrl!, supabaseServiceRoleKey!, {
          auth: { autoRefreshToken: false, persistSession: false },
        })
      : null;

    afterAll(async () => {
      if (!adminClient) return;
      for (const id of createdUserIds) {
        await adminClient.auth.admin.deleteUser(id);
      }
    }, 20_000);

    it("memblokir akses langsung ke drive_integrations dan membatasi ubah school_settings untuk Admin saja", async () => {
      if (!adminClient) return;

      const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const password = "TestPassword123!";
      const guruEmail = `test-p3-guru-${suffix}@example.com`;

      const { data: guruAuth, error: guruErr } =
        await adminClient.auth.admin.createUser({
          email: guruEmail,
          password,
          email_confirm: true,
        });
      expect(guruErr).toBeNull();
      const guruId = guruAuth.user!.id;
      createdUserIds.push(guruId);

      const { error: profErr } = await adminClient.from("profiles").insert({
        id: guruId,
        full_name: "Guru Uji P3",
        email: guruEmail,
        role: "guru",
        is_active: true,
      });
      expect(profErr).toBeNull();

      const anonClient = createClient<Database>(
        supabaseUrl!,
        supabaseAnonKey!,
        { auth: { autoRefreshToken: false, persistSession: false } }
      );
      const guruClient = createClient<Database>(
        supabaseUrl!,
        supabaseAnonKey!,
        { auth: { autoRefreshToken: false, persistSession: false } }
      );
      await guruClient.auth.signInWithPassword({
        email: guruEmail,
        password,
      });

      // 1. Anon dan Guru ditolak membaca/menulis drive_integrations
      const { error: anonDriveErr } = await anonClient
        .from("drive_integrations")
        .select("*");
      expect(anonDriveErr).not.toBeNull();

      const { error: guruDriveErr } = await guruClient
        .from("drive_integrations")
        .select("*");
      expect(guruDriveErr).not.toBeNull();

      const { error: guruDriveInsertErr } = await guruClient
        .from("drive_integrations")
        .insert({ provider: "google_drive", status: "connected" });
      expect(guruDriveInsertErr).not.toBeNull();

      // 2. Guru aktif dapat membaca school_settings tetapi tidak boleh mengubahnya
      const { data: settingsRow, error: settingsSelectErr } = await guruClient
        .from("school_settings")
        .select("id, school_name")
        .eq("singleton_key", "default")
        .maybeSingle();
      expect(settingsSelectErr).toBeNull();
      expect(settingsRow).not.toBeNull();

      const { data: updatedByGuru, error: guruUpdateErr } = await guruClient
        .from("school_settings")
        .update({ school_name: "Diubah Ilegal" })
        .eq("singleton_key", "default")
        .select("id");
      expect(
        guruUpdateErr !== null ||
          (Array.isArray(updatedByGuru) && updatedByGuru.length === 0)
      ).toBe(true);
    }, 20_000);
  }
);
