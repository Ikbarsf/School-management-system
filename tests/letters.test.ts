import { afterAll, beforeAll, describe, expect, it } from "vitest";
import PizZip from "pizzip";
import { createClient } from "@supabase/supabase-js";
import {
  buildMergedLetterRenderData,
  DocxTemplateError,
  extractPlaceholdersFromDocx,
  formatLetterNumberFromPattern,
  formatTanggalSuratIndonesia,
  renderDocxFromTemplate,
} from "@/lib/letters/docx";
import {
  createSimpleDocxFromBodyXml,
  STARTER_LETTER_TEMPLATES,
} from "@/lib/letters/starter-templates";
import {
  buildGeneratedLetterFilename,
  deriveRecipientAndSubject,
  executeLetterFinalizationWithCompensation,
  executeTemplateUploadWithCompensation,
  LetterWorkflowError,
  validateRequiredTemplateInputs,
} from "@/lib/letters/workflow";
import type { Database } from "@/types/database";

function readDocumentXmlText(docxBytes: Uint8Array): string {
  const zip = new PizZip(docxBytes);
  return zip.file("word/document.xml")?.asText() ?? "";
}

describe("DOCX placeholder extraction, rendering, & starter templates", () => {
  it("keempat starter template memiliki struktur DOCX valid, placeholder lengkap, dan dapat dirender bersih", () => {
    expect(STARTER_LETTER_TEMPLATES).toHaveLength(4);

    for (const starter of STARTER_LETTER_TEMPLATES) {
      const bytes = starter.buildDocxBytes();
      const fields = extractPlaceholdersFromDocx(bytes);
      const keys = fields.map((f) => f.key);

      expect(keys).toContain("nomor_surat");
      expect(keys).toContain("nama_sekolah");
      expect(keys).toContain("tanggal_surat");

      const sampleInputs: Record<string, string> = {};
      for (const field of fields) {
        if (field.source === "input") {
          sampleInputs[field.key] =
            field.type === "date" ? "2026-12-20" : `Nilai_${field.key}`;
        }
      }

      const renderData = buildMergedLetterRenderData({
        formData: sampleInputs,
        schoolSettings: {
          school_name: "SMAN 1 Nusantara",
          school_address: "Jl. Pendidikan No. 10, Bandung",
          school_phone: "022-7654321",
        },
        letterDate: "2026-12-18",
        letterNumber: `001/${starter.code}/XII/2026`,
      });

      const rendered = renderDocxFromTemplate(bytes, renderData);
      const xml = readDocumentXmlText(rendered);

      expect(xml).toContain("SMAN 1 Nusantara");
      expect(xml).toContain(`001/${starter.code}/XII/2026`);
      expect(xml).toContain("18 Desember 2026");
      expect(xml).not.toMatch(/\{\{[^}]+\}\}/);
    }
  });

  it("menangani placeholder DOCX yang terpecah di beberapa <w:r> XML run (gaya Microsoft Word)", () => {
    const splitRunDocx = createSimpleDocxFromBodyXml(
      `<w:p>
        <w:r><w:t>Kepada {{nama_</w:t></w:r>
        <w:r><w:t>siswa}} di kelas {{kelas}}</w:t></w:r>
      </w:p>`
    );

    const fields = extractPlaceholdersFromDocx(splitRunDocx);
    expect(fields.map((f) => f.key)).toEqual(["nama_siswa", "kelas"]);

    const rendered = renderDocxFromTemplate(splitRunDocx, {
      nama_siswa: "Alya Putri",
      kelas: "XI IPA 1",
    });
    const xml = readDocumentXmlText(rendered);
    expect(xml).toContain("Alya Putri");
    expect(xml).toContain("XI IPA 1");
    expect(xml).not.toContain("{{");
  });

  it("menolak berkas non-DOCX dan sintaks placeholder yang rusak", () => {
    expect(() =>
      extractPlaceholdersFromDocx(new TextEncoder().encode("not a zip"))
    ).toThrow(DocxTemplateError);

    const brokenTagDocx = createSimpleDocxFromBodyXml(
      `<w:p><w:r><w:t>Nomor: {{nomor_surat</w:t></w:r></w:p>`
    );
    expect(() => extractPlaceholdersFromDocx(brokenTagDocx)).toThrow(
      DocxTemplateError
    );
  });

  it("memformat nomor surat & tanggal Indonesia secara konsisten", () => {
    expect(formatTanggalSuratIndonesia("2026-12-18")).toBe("18 Desember 2026");
    expect(
      formatLetterNumberFromPattern({
        pattern: "{seq}/{code}/{roman_month}/{year}",
        sequenceNumber: 7,
        templateCode: "sk-sa",
        letterDate: "2026-12-18",
      })
    ).toBe("007/SK-SA/XII/2026");

    expect(
      formatLetterNumberFromPattern({
        pattern: "{seq}/{code}/SMAN1/{month}/{year}",
        sequenceNumber: 12,
        templateCode: "ST",
        letterDate: "2026-01-05",
      })
    ).toBe("012/ST/SMAN1/01/2026");

    expect(
      buildGeneratedLetterFilename("007/SK-SA/XII/2026", "Siti Rahmawati")
    ).toBe("007-SK-SA-XII-2026_Siti-Rahmawati.docx");
  });
});

describe("Workflow validasi & kompensasi surat-menyurat", () => {
  const starter = STARTER_LETTER_TEMPLATES[0];
  const templateBytes = starter.buildDocxBytes();
  const parsedPlaceholders = extractPlaceholdersFromDocx(templateBytes);

  it("menolak finalisasi bila ada field wajib yang kosong", async () => {
    const missing = validateRequiredTemplateInputs(parsedPlaceholders, {
      nama_siswa: "Budi",
    });
    expect(missing).toMatch(/wajib diisi/i);

    await expect(
      executeLetterFinalizationWithCompensation({
        letterId: "ltr-1",
        isNewRecord: true,
        template: {
          id: "tpl-1",
          code: starter.code,
          name: starter.name,
          drive_file_id: "drv-tpl-1",
          placeholders: parsedPlaceholders,
          number_pattern: starter.numberPattern,
        },
        letterDate: "2026-12-18",
        formData: { nama_siswa: "Budi" },
        archiveFolderId: null,
        schoolSettings: null,
        actorId: "u-tu",
        downloadTemplateFromDrive: async () => templateBytes,
        allocateNextSequence: async () => 1,
        resolveArchiveDriveFolder: async () => ({
          accessToken: "tok",
          driveFolderId: "drv-arch",
          resolvedArchiveFolderId: null,
        }),
        uploadGeneratedDocx: async () => ({ id: "drv-out-1" }),
        deleteFromDrive: async () => undefined,
        persistFinalizedLetter: async () => ({ error: null }),
        writeAuditLog: async () => undefined,
      })
    ).rejects.toBeInstanceOf(LetterWorkflowError);
  });

  it("menghapus template DOCX di Drive bila penyimpanan metadata DB gagal", async () => {
    let deletedId: string | null = null;

    await expect(
      executeTemplateUploadWithCompensation({
        templateId: "tpl-err",
        code: "SK-SA",
        name: "Surat Keterangan",
        description: null,
        numberPattern: "{seq}/{code}/{roman_month}/{year}",
        originalFilename: "sk.docx",
        fileBytes: templateBytes,
        createdBy: "u-admin",
        ensureTemplateDriveFolder: async () => ({
          accessToken: "tok",
          driveFolderId: "drv-tpl-folder",
        }),
        uploadToDrive: async () => ({ id: "drv-tpl-orphan" }),
        deleteFromDrive: async ({ driveFileId }) => {
          deletedId = driveFileId;
        },
        insertTemplateRecord: async () => ({
          error: "Kode template duplikat",
        }),
        writeAuditLog: async () => undefined,
      })
    ).rejects.toBeInstanceOf(LetterWorkflowError);

    expect(deletedId).toBe("drv-tpl-orphan");
  });

  it("menghapus file surat hasil generate di Drive bila persistensi arsip DB gagal, dan sukses bila DB berhasil", async () => {
    const completeForm: Record<string, string> = {};
    for (const f of parsedPlaceholders) {
      if (f.source === "input") {
        completeForm[f.key] = `Isi_${f.key}`;
      }
    }

    let compensatedDriveId: string | null = null;
    await expect(
      executeLetterFinalizationWithCompensation({
        letterId: "ltr-fail",
        isNewRecord: true,
        template: {
          id: "tpl-1",
          code: starter.code,
          name: starter.name,
          drive_file_id: "drv-tpl-1",
          placeholders: parsedPlaceholders,
          number_pattern: starter.numberPattern,
        },
        letterDate: "2026-12-18",
        formData: completeForm,
        archiveFolderId: null,
        schoolSettings: null,
        actorId: "u-tu",
        downloadTemplateFromDrive: async () => templateBytes,
        allocateNextSequence: async () => 5,
        resolveArchiveDriveFolder: async () => ({
          accessToken: "tok",
          driveFolderId: "drv-arch",
          resolvedArchiveFolderId: null,
        }),
        uploadGeneratedDocx: async () => ({ id: "drv-generated-orphan" }),
        deleteFromDrive: async ({ driveFileId }) => {
          compensatedDriveId = driveFileId;
        },
        persistFinalizedLetter: async () => ({ error: "DB connection error" }),
        writeAuditLog: async () => undefined,
      })
    ).rejects.toBeInstanceOf(LetterWorkflowError);

    expect(compensatedDriveId).toBe("drv-generated-orphan");

    let loggedAction: string | null = null;
    const ok = await executeLetterFinalizationWithCompensation({
      letterId: "ltr-ok",
      isNewRecord: true,
      template: {
        id: "tpl-1",
        code: starter.code,
        name: starter.name,
        drive_file_id: "drv-tpl-1",
        placeholders: parsedPlaceholders,
        number_pattern: starter.numberPattern,
      },
      letterDate: "2026-12-18",
      formData: completeForm,
      archiveFolderId: null,
      schoolSettings: {
        school_name: "SMA Nusantara",
        school_address: "Jl. Merdeka 1, Yogyakarta",
        school_phone: "0274-112233",
      },
      actorId: "u-tu",
      downloadTemplateFromDrive: async () => templateBytes,
      allocateNextSequence: async () => 12,
      resolveArchiveDriveFolder: async () => ({
        accessToken: "tok",
        driveFolderId: "drv-arch",
        resolvedArchiveFolderId: "folder-surat-keluar",
      }),
      uploadGeneratedDocx: async () => ({ id: "drv-generated-ok" }),
      deleteFromDrive: async () => undefined,
      persistFinalizedLetter: async () => ({ error: null }),
      writeAuditLog: async (entry) => {
        loggedAction = entry.action;
      },
    });

    expect(ok.letterNumber).toBe("012/SK-SA/XII/2026");
    expect(loggedAction).toBe("letter.finalize");

    const derived = deriveRecipientAndSubject(completeForm, starter.name);
    expect(derived.recipientName).toBe("Isi_nama_siswa");
    expect(derived.subject).toBe("Isi_keperluan");
  });
});

// Integration tests untuk Fase 5 (RLS & atomic numbering sequence di Supabase live)
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const hasLiveSupabase = Boolean(
  supabaseUrl && supabaseAnonKey && supabaseServiceRoleKey
);

describe.skipIf(!hasLiveSupabase)(
  "Supabase RLS & atomic letter numbering Fase 5 (live)",
  () => {
    const adminClient = hasLiveSupabase
      ? createClient<Database>(supabaseUrl!, supabaseServiceRoleKey!, {
          auth: { autoRefreshToken: false, persistSession: false },
        })
      : null;

    const createdUserIds: string[] = [];
    const createdFolderIds: string[] = [];
    const createdTemplateIds: string[] = [];
    const createdLetterIds: string[] = [];
    const testScopeKey = `TEST_${Date.now()}`;
    let migrationApplied = false;

    const makeAuthClient = async (email: string, password: string) => {
      const client = createClient<Database>(supabaseUrl!, supabaseAnonKey!, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { error } = await client.auth.signInWithPassword({
        email,
        password,
      });
      if (error) throw error;
      return client;
    };

    beforeAll(async () => {
      if (!adminClient) return;
      const { error } = await adminClient
        .from("letter_templates")
        .select("id")
        .limit(1);
      migrationApplied = !error;
    });

    afterAll(async () => {
      if (!adminClient) return;
      for (const id of createdLetterIds) {
        await adminClient.from("letters").delete().eq("id", id);
      }
      for (const id of createdTemplateIds) {
        await adminClient.from("letter_templates").delete().eq("id", id);
      }
      await adminClient
        .from("letter_number_sequences")
        .delete()
        .eq("scope_key", testScopeKey);
      for (const id of createdFolderIds) {
        await adminClient.from("folders").delete().eq("id", id);
      }
      for (const uid of createdUserIds) {
        await adminClient.from("profiles").delete().eq("id", uid);
        await adminClient.auth.admin.deleteUser(uid);
      }
    }, 30_000);

    it("menguji RLS template/surat, proteksi guru & kepala sekolah, serta alokasi nomor surat atomik paralel", async () => {
      if (!adminClient || !migrationApplied) {
        return;
      }

      const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const password = "TestPassword#2026!";

      const createUser = async (
        role: "admin" | "staff_tu" | "guru" | "kepala_sekolah",
        label: string
      ) => {
        const email = `phase5_${role}_${suffix}@example.test`;
        const { data, error } = await adminClient.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
        });
        if (error || !data.user) throw error;
        createdUserIds.push(data.user.id);
        const { error: profErr } = await adminClient.from("profiles").insert({
          id: data.user.id,
          full_name: label,
          email,
          role,
          is_active: true,
        });
        if (profErr) throw profErr;
        return { id: data.user.id, email };
      };

      const [adminUser, tuUser, guruUser, kepsekUser] = await Promise.all([
        createUser("admin", "Admin Test P5"),
        createUser("staff_tu", "Staff TU Test P5"),
        createUser("guru", "Guru Test P5"),
        createUser("kepala_sekolah", "Kepsek Test P5"),
      ]);

      // Buat 2 folder arsip: satu diizinkan ke Kepsek, satu ditolak untuk Kepsek
      const [
        { data: allowedFolder, error: afErr },
        { data: restrictedFolder, error: rfErr },
      ] = await Promise.all([
        adminClient
          .from("folders")
          .insert({
            name: `Arsip Diizinkan ${suffix}`,
            created_by: adminUser.id,
          })
          .select("id")
          .single(),
        adminClient
          .from("folders")
          .insert({
            name: `Arsip Rahasia ${suffix}`,
            created_by: adminUser.id,
          })
          .select("id")
          .single(),
      ]);
      if (afErr || !allowedFolder) throw afErr;
      createdFolderIds.push(allowedFolder.id);
      if (rfErr || !restrictedFolder) throw rfErr;
      createdFolderIds.push(restrictedFolder.id);

      await adminClient.from("folder_permissions").insert({
        folder_id: allowedFolder.id,
        principal_type: "role",
        principal_role: "kepala_sekolah",
        can_view: true,
        can_download: true,
        can_upload: false,
        can_manage: false,
        granted_by: adminUser.id,
      });

      // Buat template oleh Admin via RLS client
      const [adminAuth, tuAuth, guruAuth, kepsekAuth] = await Promise.all([
        makeAuthClient(adminUser.email, password),
        makeAuthClient(tuUser.email, password),
        makeAuthClient(guruUser.email, password),
        makeAuthClient(kepsekUser.email, password),
      ]);

      const tplCode = `T${Date.now().toString().slice(-6)}`;
      const { data: tpl, error: tplInsertErr } = await adminAuth
        .from("letter_templates")
        .insert({
          code: tplCode,
          name: "Template Uji Fase 5",
          drive_file_id: `drv_tpl_${suffix}`,
          original_filename: "uji.docx",
          file_size_bytes: 1024,
          placeholders: [],
          is_active: true,
          created_by: adminUser.id,
        })
        .select("id")
        .single();
      expect(tplInsertErr).toBeNull();
      expect(tpl?.id).toBeTruthy();
      createdTemplateIds.push(tpl!.id);

      // Staff TU tidak boleh membuat template, tapi boleh membaca template aktif
      const { error: tuTplErr } = await tuAuth.from("letter_templates").insert({
        code: `X${tplCode}`,
        name: "Ilegal TU",
        drive_file_id: `drv_bad_${suffix}`,
        original_filename: "bad.docx",
        created_by: tuUser.id,
      });
      expect(tuTplErr).not.toBeNull();

      const { data: tuTplList } = await tuAuth
        .from("letter_templates")
        .select("id")
        .eq("id", tpl!.id);
      expect(tuTplList).toHaveLength(1);

      // Guru tidak boleh melihat template atau surat, dan tidak boleh alokasi nomor
      const { data: guruTplList } = await guruAuth
        .from("letter_templates")
        .select("id")
        .eq("id", tpl!.id);
      expect(guruTplList).toHaveLength(0);

      const { error: guruSeqErr } = await guruAuth.rpc(
        "allocate_next_letter_number",
        {
          p_scope_key: testScopeKey,
          p_year: 2026,
        }
      );
      expect(guruSeqErr).not.toBeNull();

      // Alokasi paralel dari Admin + TU tidak boleh menghasilkan nomor urut duplikat
      const seqResults = await Promise.all([
        tuAuth.rpc("allocate_next_letter_number", {
          p_scope_key: testScopeKey,
          p_year: 2026,
        }),
        adminAuth.rpc("allocate_next_letter_number", {
          p_scope_key: testScopeKey,
          p_year: 2026,
        }),
        tuAuth.rpc("allocate_next_letter_number", {
          p_scope_key: testScopeKey,
          p_year: 2026,
        }),
      ]);
      const allocatedNums = seqResults.map((r) => {
        expect(r.error).toBeNull();
        return r.data;
      });
      expect(new Set(allocatedNums).size).toBe(3);
      expect(allocatedNums.slice().sort((a, b) => a! - b!)).toEqual([1, 2, 3]);

      // Buat 1 draft, 1 final di folder diizinkan, 1 final di folder terbatas
      const { data: draftRow, error: draftErr } = await tuAuth
        .from("letters")
        .insert({
          template_id: tpl!.id,
          template_name_snapshot: "Template Uji Fase 5",
          template_code_snapshot: tplCode,
          letter_date: "2026-12-18",
          recipient_name: "Draft Siswa",
          subject: "Draft Uji",
          status: "draft",
          created_by: tuUser.id,
        })
        .select("id")
        .single();
      expect(draftErr).toBeNull();
      createdLetterIds.push(draftRow!.id);

      const { data: finalAllowed } = await adminClient
        .from("letters")
        .insert({
          template_id: tpl!.id,
          template_name_snapshot: "Template Uji Fase 5",
          template_code_snapshot: tplCode,
          letter_number: `001/${tplCode}/XII/2026-${suffix}`,
          sequence_number: 1,
          sequence_year: 2026,
          letter_date: "2026-12-18",
          recipient_name: "Siswa Diizinkan",
          subject: "Surat Diizinkan",
          generated_drive_file_id: `drv_final_ok_${suffix}`,
          generated_filename: "ok.docx",
          archive_folder_id: allowedFolder.id,
          status: "final",
          created_by: tuUser.id,
          finalized_by: tuUser.id,
          finalized_at: new Date().toISOString(),
        })
        .select("id")
        .single();
      createdLetterIds.push(finalAllowed!.id);

      const { data: finalRestricted } = await adminClient
        .from("letters")
        .insert({
          template_id: tpl!.id,
          template_name_snapshot: "Template Uji Fase 5",
          template_code_snapshot: tplCode,
          letter_number: `002/${tplCode}/XII/2026-${suffix}`,
          sequence_number: 2,
          sequence_year: 2026,
          letter_date: "2026-12-18",
          recipient_name: "Siswa Rahasia",
          subject: "Surat Terbatas",
          generated_drive_file_id: `drv_final_no_${suffix}`,
          generated_filename: "no.docx",
          archive_folder_id: restrictedFolder.id,
          status: "final",
          created_by: tuUser.id,
          finalized_by: tuUser.id,
          finalized_at: new Date().toISOString(),
        })
        .select("id")
        .single();
      createdLetterIds.push(finalRestricted!.id);

      // Kepala Sekolah hanya melihat finalAllowed, tidak melihat draft atau finalRestricted
      const { data: kepsekLetters } = await kepsekAuth
        .from("letters")
        .select("id")
        .in("id", [draftRow!.id, finalAllowed!.id, finalRestricted!.id]);
      expect(kepsekLetters?.map((l) => l.id)).toEqual([finalAllowed!.id]);

      // Guru tidak melihat surat apa pun
      const { data: guruLetters } = await guruAuth
        .from("letters")
        .select("id")
        .in("id", [draftRow!.id, finalAllowed!.id, finalRestricted!.id]);
      expect(guruLetters).toHaveLength(0);

      // Surat final tidak bisa diubah atau dihapus oleh Staff TU (ditolak oleh RLS & trigger)
      const { error: tamperErr, data: tamperRows } = await tuAuth
        .from("letters")
        .update({ recipient_name: "Diubah Ilegal" })
        .eq("id", finalAllowed!.id)
        .select("id");
      expect(
        tamperErr !== null ||
          (Array.isArray(tamperRows) && tamperRows.length === 0)
      ).toBe(true);

      const { error: deleteFinalErr, data: deletedRows } = await tuAuth
        .from("letters")
        .delete()
        .eq("id", finalAllowed!.id)
        .select("id");
      expect(
        deleteFinalErr !== null ||
          (Array.isArray(deletedRows) && deletedRows.length === 0)
      ).toBe(true);

      const { data: verifiedFinal } = await adminClient
        .from("letters")
        .select("recipient_name, status")
        .eq("id", finalAllowed!.id)
        .single();
      expect(verifiedFinal).toEqual({
        recipient_name: "Siswa Diizinkan",
        status: "final",
      });
    }, 30_000);
  }
);
