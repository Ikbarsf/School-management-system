import { afterAll, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import {
  DocumentValidationError,
  sanitizeFileName,
  validateUploadedDocument,
} from "@/lib/documents/validation";
import {
  DocumentAccessDeniedError,
  DocumentUploadPersistenceError,
  executeAuthorizedDocumentDownload,
  executeDocumentUploadWithCompensation,
} from "@/lib/documents/workflow";
import type { Database } from "@/types/database";

function makeZipWithEntries(entries: string[]): Uint8Array {
  const header = new Uint8Array([
    0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00,
  ]);
  const payload = new TextEncoder().encode(entries.join(" "));
  const out = new Uint8Array(header.length + payload.length);
  out.set(header, 0);
  out.set(payload, header.length);
  return out;
}

describe("Document upload validation & filename sanitization", () => {
  it("mensanitasi path traversal, karakter berbahaya, dan ekstensi valid", () => {
    expect(sanitizeFileName("../../evil/rapor<2026>?.pdf")).toBe(
      "rapor_2026__.pdf"
    );
    expect(sanitizeFileName("...hidden.pdf")).toBe("hidden.pdf");
  });

  it("menerima PDF, DOCX, XLSX, PPTX, JPG, PNG dengan magic bytes valid", () => {
    const pdfBytes = new TextEncoder().encode("%PDF-1.7\n1 0 obj\n%%EOF");
    const pdf = validateUploadedDocument({
      fileName: "SK Tugas 2026.pdf",
      declaredMimeType: "application/pdf",
      bytes: pdfBytes,
      displayName: "SK Pembagian Tugas",
    });
    expect(pdf.extension).toBe("pdf");
    expect(pdf.canonicalMimeType).toBe("application/pdf");
    expect(pdf.displayName).toBe("SK Pembagian Tugas");

    const pngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
    ]);
    const png = validateUploadedDocument({
      fileName: "foto.png",
      declaredMimeType: "image/png",
      bytes: pngBytes,
    });
    expect(png.extension).toBe("png");

    const jpgBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const jpg = validateUploadedDocument({
      fileName: "scan.jpg",
      declaredMimeType: "image/jpeg",
      bytes: jpgBytes,
    });
    expect(jpg.extension).toBe("jpg");

    const docxBytes = makeZipWithEntries([
      "[Content_Types].xml",
      "word/document.xml",
    ]);
    const docx = validateUploadedDocument({
      fileName: "surat.docx",
      declaredMimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      bytes: docxBytes,
    });
    expect(docx.extension).toBe("docx");

    const xlsxBytes = makeZipWithEntries([
      "[Content_Types].xml",
      "xl/workbook.xml",
    ]);
    const xlsx = validateUploadedDocument({
      fileName: "nilai.xlsx",
      bytes: xlsxBytes,
    });
    expect(xlsx.extension).toBe("xlsx");

    const pptxBytes = makeZipWithEntries([
      "[Content_Types].xml",
      "ppt/presentation.xml",
    ]);
    const pptx = validateUploadedDocument({
      fileName: "materi.pptx",
      bytes: pptxBytes,
    });
    expect(pptx.extension).toBe("pptx");
  });

  it("menolak file 0 byte, ukuran melebihi batas, ekstensi terlarang, MIME palsu, dan magic bytes palsu", () => {
    expect(() =>
      validateUploadedDocument({
        fileName: "kosong.pdf",
        bytes: new Uint8Array(),
      })
    ).toThrow(DocumentValidationError);

    expect(() =>
      validateUploadedDocument({
        fileName: "besar.pdf",
        bytes: new TextEncoder().encode("%PDF-1.7"),
        maxSizeBytes: 5,
      })
    ).toThrow(/melebihi batas/i);

    expect(() =>
      validateUploadedDocument({
        fileName: "malware.exe",
        bytes: new Uint8Array([0x4d, 0x5a, 0x90, 0x00]),
      })
    ).toThrow(DocumentValidationError);

    expect(() =>
      validateUploadedDocument({
        fileName: "script.svg",
        declaredMimeType: "image/svg+xml",
        bytes: new TextEncoder().encode("<svg></svg>"),
      })
    ).toThrow(DocumentValidationError);

    // Ekstensi .pdf namun isinya bukan PDF
    expect(() =>
      validateUploadedDocument({
        fileName: "palsu.pdf",
        declaredMimeType: "application/pdf",
        bytes: new TextEncoder().encode(
          "<html><script>alert(1)</script></html>"
        ),
      })
    ).toThrow(/Isi berkas tidak sesuai/i);

    // Ekstensi .pdf tetapi declared MIME HTML
    expect(() =>
      validateUploadedDocument({
        fileName: "palsu2.pdf",
        declaredMimeType: "text/html",
        bytes: new TextEncoder().encode("%PDF-1.7"),
      })
    ).toThrow(DocumentValidationError);
  });
});

describe("Document upload compensation & download authorization workflow", () => {
  const sampleBytes = new TextEncoder().encode("%PDF-1.7\n%ok");
  const validated = validateUploadedDocument({
    fileName: "dokumen.pdf",
    declaredMimeType: "application/pdf",
    bytes: sampleBytes,
  });

  it("menjalankan kompensasi hapus file Drive saat insert metadata DB gagal", async () => {
    let deletedDriveId: string | null = null;
    let recordedUploadFailed = false;

    await expect(
      executeDocumentUploadWithCompensation({
        documentId: "doc-1",
        actor: { id: "u-1", fullName: "Staff TU", role: "staff_tu" },
        folderId: "f-1",
        description: null,
        validated,
        bytes: sampleBytes,
        ensureTargetDriveFolderId: async () => ({
          accessToken: "token",
          driveFolderId: "drv-folder-1",
        }),
        uploadToDrive: async () => ({ id: "drv-file-1" }),
        deleteFromDrive: async ({ driveFileId }) => {
          deletedDriveId = driveFileId;
        },
        insertActiveDocument: async () => ({
          error: "DB constraint violation",
        }),
        insertFailedReconciliation: async () => {
          recordedUploadFailed = true;
        },
        writeAuditLog: async () => undefined,
      })
    ).rejects.toMatchObject({
      name: "DocumentUploadPersistenceError",
      compensated: true,
    } satisfies Partial<DocumentUploadPersistenceError>);

    expect(deletedDriveId).toBe("drv-file-1");
    expect(recordedUploadFailed).toBe(false);
  });

  it("mencatat status upload_failed & audit log bila kompensasi Drive juga gagal", async () => {
    let failedRecordStatus: string | null = null;
    let auditAction: string | null = null;

    await expect(
      executeDocumentUploadWithCompensation({
        documentId: "doc-2",
        actor: { id: "u-1", fullName: "Staff TU", role: "staff_tu" },
        folderId: "f-1",
        description: null,
        validated,
        bytes: sampleBytes,
        ensureTargetDriveFolderId: async () => ({
          accessToken: "token",
          driveFolderId: "drv-folder-1",
        }),
        uploadToDrive: async () => ({ id: "drv-file-2" }),
        deleteFromDrive: async () => {
          throw new Error("Drive network timeout");
        },
        insertActiveDocument: async () => ({
          error: "DB offline",
        }),
        insertFailedReconciliation: async (rec) => {
          failedRecordStatus = rec.status;
        },
        writeAuditLog: async (entry) => {
          auditAction = entry.action;
        },
      })
    ).rejects.toMatchObject({
      name: "DocumentUploadPersistenceError",
      compensated: false,
    });

    expect(failedRecordStatus).toBe("upload_failed");
    expect(auditAction).toBe("document.upload_failed");
  });

  it("memblokir unduhan bila hanya punya izin view (canDownload=false) dan mencatat audit log saat sah", async () => {
    const docMeta = {
      id: "doc-3",
      folder_id: "f-1",
      name: "Rapor Semester",
      original_filename: "rapor.pdf",
      drive_file_id: "drv-3",
      mime_type: "application/pdf",
      file_extension: "pdf",
      file_size_bytes: 1200,
      status: "active" as const,
    };

    await expect(
      executeAuthorizedDocumentDownload({
        document: docMeta,
        canView: true,
        canDownload: false,
        canManage: false,
        mode: "download",
        fetchDriveStream: async () => new Response("pdf"),
        writeAuditLog: async () => undefined,
      })
    ).rejects.toBeInstanceOf(DocumentAccessDeniedError);

    let loggedAction: string | null = null;
    const ok = await executeAuthorizedDocumentDownload({
      document: docMeta,
      canView: true,
      canDownload: true,
      canManage: false,
      mode: "preview",
      fetchDriveStream: async () => new Response("pdf"),
      writeAuditLog: async (action) => {
        loggedAction = action;
      },
    });

    expect(ok.isInline).toBe(true);
    expect(ok.downloadFilename).toBe("Rapor Semester.pdf");
    expect(loggedAction).toBe("document.preview");
  });
});

// Integration test RLS Supabase Fase 4
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const hasLiveSupabase = Boolean(
  supabaseUrl && supabaseAnonKey && supabaseServiceRoleKey
);

describe.skipIf(!hasLiveSupabase)(
  "Supabase RLS documents & append-only audit_logs (live)",
  () => {
    const createdUserIds: string[] = [];
    const createdFolderIds: string[] = [];
    const createdDocIds: string[] = [];

    const adminClient = hasLiveSupabase
      ? createClient<Database>(supabaseUrl!, supabaseServiceRoleKey!, {
          auth: { autoRefreshToken: false, persistSession: false },
        })
      : null;

    afterAll(async () => {
      if (!adminClient) return;
      for (const id of createdDocIds) {
        const { error } = await adminClient
          .from("documents")
          .delete()
          .eq("id", id);
        if (error) {
          console.error(
            "[test cleanup] gagal hapus dokumen uji:",
            error.message
          );
        }
      }
      for (const id of [...createdFolderIds].reverse()) {
        const { error } = await adminClient
          .from("folders")
          .delete()
          .eq("id", id);
        if (error) {
          console.error(
            "[test cleanup] gagal hapus folder uji:",
            error.message
          );
        }
      }
      for (const id of createdUserIds) {
        const { error } = await adminClient.auth.admin.deleteUser(id);
        if (error) {
          console.error("[test cleanup] gagal hapus user uji:", error.message);
        }
      }
    }, 20_000);

    it("menegakkan RLS documents dan append-only audit_logs", async () => {
      if (!adminClient) return;

      // Pastikan tabel fase 4 sudah diterapkan sebelum menjalankan test live
      const { error: schemaCheckErr } = await adminClient
        .from("documents")
        .select("id")
        .limit(1);
      if (schemaCheckErr) {
        // Lewati bila user belum menjalankan 0004_phase4_documents_and_audit_logs.sql di Supabase
        return;
      }

      const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const password = "TestPassword123!";
      const adminEmail = `test-p4-admin-${suffix}@example.com`;
      const guruEmail = `test-p4-guru-${suffix}@example.com`;
      const kepsekEmail = `test-p4-kepsek-${suffix}@example.com`;

      const [adminAuth, guruAuth, kepsekAuth] = await Promise.all([
        adminClient.auth.admin.createUser({
          email: adminEmail,
          password,
          email_confirm: true,
        }),
        adminClient.auth.admin.createUser({
          email: guruEmail,
          password,
          email_confirm: true,
        }),
        adminClient.auth.admin.createUser({
          email: kepsekEmail,
          password,
          email_confirm: true,
        }),
      ]);

      const adminId = adminAuth.data.user!.id;
      const guruId = guruAuth.data.user!.id;
      const kepsekId = kepsekAuth.data.user!.id;
      createdUserIds.push(adminId, guruId, kepsekId);

      await adminClient.from("profiles").insert([
        {
          id: adminId,
          full_name: "Admin Uji P4",
          email: adminEmail,
          role: "admin",
          is_active: true,
        },
        {
          id: guruId,
          full_name: "Guru Uji P4",
          email: guruEmail,
          role: "guru",
          is_active: true,
        },
        {
          id: kepsekId,
          full_name: "Kepsek Uji P4",
          email: kepsekEmail,
          role: "kepala_sekolah",
          is_active: true,
        },
      ]);

      const { data: allowedFolder } = await adminClient
        .from("folders")
        .insert({ name: `P4 Allowed ${suffix}`, created_by: adminId })
        .select("id")
        .single();
      const { data: privateFolder } = await adminClient
        .from("folders")
        .insert({ name: `P4 Private ${suffix}`, created_by: adminId })
        .select("id")
        .single();
      createdFolderIds.push(allowedFolder!.id, privateFolder!.id);

      await adminClient.from("folder_permissions").insert([
        {
          folder_id: allowedFolder!.id,
          principal_type: "role",
          principal_role: "guru",
          can_view: true,
          can_download: true,
          can_upload: false,
          can_manage: false,
          granted_by: adminId,
        },
        {
          folder_id: allowedFolder!.id,
          principal_type: "role",
          principal_role: "kepala_sekolah",
          can_view: true,
          can_download: true,
          can_upload: false,
          can_manage: false,
          granted_by: adminId,
        },
      ]);

      const { data: allowedDoc } = await adminClient
        .from("documents")
        .insert({
          folder_id: allowedFolder!.id,
          name: "Dokumen Boleh",
          original_filename: "boleh.pdf",
          drive_file_id: `drv-allowed-${suffix}`,
          mime_type: "application/pdf",
          file_extension: "pdf",
          file_size_bytes: 1024,
          uploaded_by: adminId,
          status: "active",
        })
        .select("id")
        .single();

      const { data: privateDoc } = await adminClient
        .from("documents")
        .insert({
          folder_id: privateFolder!.id,
          name: "Dokumen Rahasia",
          original_filename: "rahasia.pdf",
          drive_file_id: `drv-private-${suffix}`,
          mime_type: "application/pdf",
          file_extension: "pdf",
          file_size_bytes: 1024,
          uploaded_by: adminId,
          status: "active",
        })
        .select("id")
        .single();

      createdDocIds.push(allowedDoc!.id, privateDoc!.id);

      const { data: auditRow } = await adminClient
        .from("audit_logs")
        .insert({
          actor_id: adminId,
          actor_name: "Admin Uji P4",
          actor_role: "admin",
          action: "document.upload",
          entity_type: "document",
          entity_id: allowedDoc!.id,
          folder_id: allowedFolder!.id,
        })
        .select("id")
        .single();

      const guruClient = createClient<Database>(
        supabaseUrl!,
        supabaseAnonKey!,
        { auth: { autoRefreshToken: false, persistSession: false } }
      );
      const kepsekClient = createClient<Database>(
        supabaseUrl!,
        supabaseAnonKey!,
        { auth: { autoRefreshToken: false, persistSession: false } }
      );

      await guruClient.auth.signInWithPassword({ email: guruEmail, password });
      await kepsekClient.auth.signInWithPassword({
        email: kepsekEmail,
        password,
      });

      // 1. Guru hanya melihat dokumen di allowedFolder, tidak di privateFolder
      const { data: guruDocs } = await guruClient
        .from("documents")
        .select("id")
        .in("id", [allowedDoc!.id, privateDoc!.id]);
      expect(guruDocs?.map((d) => d.id)).toEqual([allowedDoc!.id]);

      // 2. Guru ditolak mengubah status/nama dokumen atau menghapusnya
      const { error: guruUpdateErr, data: guruUpdated } = await guruClient
        .from("documents")
        .update({ name: "Diubah Ilegal" })
        .eq("id", allowedDoc!.id)
        .select("id");
      expect(
        guruUpdateErr !== null ||
          (Array.isArray(guruUpdated) && guruUpdated.length === 0)
      ).toBe(true);

      // 3. Guru tidak dapat melihat audit_logs; Kepsek dapat melihat log pada allowedFolder
      const { data: guruAudit } = await guruClient
        .from("audit_logs")
        .select("id")
        .eq("id", auditRow!.id);
      expect(guruAudit).toEqual([]);

      const { data: kepsekAudit } = await kepsekClient
        .from("audit_logs")
        .select("id")
        .eq("id", auditRow!.id);
      expect(kepsekAudit?.map((l) => l.id)).toEqual([auditRow!.id]);

      // 4. Audit log bersifat append-only (update & delete bahkan oleh service_role ditolak oleh trigger)
      const { error: auditUpdateErr } = await adminClient
        .from("audit_logs")
        .update({ action: "tampered" } as never)
        .eq("id", auditRow!.id);
      expect(auditUpdateErr).not.toBeNull();

      const { error: auditDeleteErr } = await adminClient
        .from("audit_logs")
        .delete()
        .eq("id", auditRow!.id);
      expect(auditDeleteErr).not.toBeNull();
    }, 20_000);
  }
);
