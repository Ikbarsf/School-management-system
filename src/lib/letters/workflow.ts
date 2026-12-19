import { sanitizeFileName } from "@/lib/documents/validation";
import type {
  LetterPlaceholderField,
  LetterTemplateRecord,
  SchoolSettingsRecord,
} from "@/types/database";
import {
  buildMergedLetterRenderData,
  extractPlaceholdersFromDocx,
  formatLetterNumberFromPattern,
  LETTER_TEMPLATE_MIME_TYPE,
  parseIsoDateParts,
  renderDocxFromTemplate,
} from "./docx";

export class LetterWorkflowError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "LetterWorkflowError";
    this.statusCode = statusCode;
  }
}

export function deriveRecipientAndSubject(
  formData: Record<string, string>,
  templateName: string
): { recipientName: string; subject: string } {
  const recipientCandidates = [
    formData.kepada,
    formData.nama_siswa,
    formData.nama_petugas,
    formData.nama_penerima,
    formData.penerima,
  ];
  const recipientName =
    recipientCandidates
      .find((val) => typeof val === "string" && val.trim().length > 0)
      ?.trim()
      .slice(0, 160) ?? "";

  const subjectCandidates = [
    formData.perihal,
    formData.keperluan,
    formData.nama_kegiatan,
    formData.acara,
    formData.kegiatan,
  ];
  const subject =
    subjectCandidates
      .find((val) => typeof val === "string" && val.trim().length > 0)
      ?.trim()
      .slice(0, 220) ?? templateName;

  return { recipientName, subject };
}

export function validateRequiredTemplateInputs(
  placeholders: LetterPlaceholderField[],
  formData: Record<string, string>
): string | null {
  for (const field of placeholders) {
    if (field.source === "system" || !field.required) continue;
    const value = formData[field.key];
    if (typeof value !== "string" || value.trim().length === 0) {
      return `Kolom "${field.label}" wajib diisi sebelum finalisasi surat.`;
    }
  }
  return null;
}

export function buildGeneratedLetterFilename(
  letterNumber: string,
  recipientName: string
): string {
  const safeNo = letterNumber.replaceAll("/", "-").replace(/\s+/g, "-");
  const safeRecipient = recipientName
    ? `_${recipientName.replace(/\s+/g, "-")}`
    : "";
  const candidate = sanitizeFileName(`${safeNo}${safeRecipient}.docx`);
  return candidate.length > 0 ? candidate : "surat-resmi.docx";
}

export interface UploadTemplateWorkflowDeps {
  templateId: string;
  code: string;
  name: string;
  description: string | null;
  numberPattern: string;
  originalFilename: string;
  fileBytes: Uint8Array;
  createdBy: string;
  ensureTemplateDriveFolder: () => Promise<{
    accessToken: string;
    driveFolderId: string;
  }>;
  uploadToDrive: (params: {
    accessToken: string;
    name: string;
    mimeType: string;
    content: Uint8Array;
    parentDriveFolderId: string;
  }) => Promise<{ id: string }>;
  deleteFromDrive: (params: {
    accessToken: string;
    driveFileId: string;
  }) => Promise<void>;
  insertTemplateRecord: (record: {
    id: string;
    code: string;
    name: string;
    description: string | null;
    drive_file_id: string;
    original_filename: string;
    file_size_bytes: number;
    placeholders: LetterPlaceholderField[];
    number_pattern: string;
    is_active: boolean;
    created_by: string;
  }) => Promise<{ error: string | null }>;
  writeAuditLog: (entry: {
    action: string;
    entityId: string;
    metadata: Record<string, unknown>;
  }) => Promise<void>;
}

export async function executeTemplateUploadWithCompensation(
  deps: UploadTemplateWorkflowDeps
): Promise<{
  templateId: string;
  placeholders: LetterPlaceholderField[];
}> {
  const placeholders = extractPlaceholdersFromDocx(deps.fileBytes);
  const safeFilename =
    sanitizeFileName(deps.originalFilename) ||
    `${deps.code.toLowerCase()}.docx`;
  const { accessToken, driveFolderId } = await deps.ensureTemplateDriveFolder();

  const driveUpload = await deps.uploadToDrive({
    accessToken,
    name: `${deps.code}_${safeFilename}`,
    mimeType: LETTER_TEMPLATE_MIME_TYPE,
    content: deps.fileBytes,
    parentDriveFolderId: driveFolderId,
  });

  const { error: dbErr } = await deps.insertTemplateRecord({
    id: deps.templateId,
    code: deps.code,
    name: deps.name,
    description: deps.description,
    drive_file_id: driveUpload.id,
    original_filename: safeFilename,
    file_size_bytes: deps.fileBytes.byteLength,
    placeholders,
    number_pattern: deps.numberPattern,
    is_active: true,
    created_by: deps.createdBy,
  });

  if (dbErr) {
    await deps
      .deleteFromDrive({
        accessToken,
        driveFileId: driveUpload.id,
      })
      .catch(() => undefined);

    throw new LetterWorkflowError(dbErr, 400);
  }

  await deps.writeAuditLog({
    action: "letter_template.create",
    entityId: deps.templateId,
    metadata: {
      templateCode: deps.code,
      templateName: deps.name,
      placeholderCount: placeholders.length,
    },
  });

  return {
    templateId: deps.templateId,
    placeholders,
  };
}

export interface FinalizeLetterWorkflowDeps {
  letterId: string;
  isNewRecord: boolean;
  template: Pick<
    LetterTemplateRecord,
    "id" | "code" | "name" | "drive_file_id" | "placeholders" | "number_pattern"
  >;
  letterDate: string;
  formData: Record<string, string>;
  archiveFolderId: string | null;
  schoolSettings: Pick<
    SchoolSettingsRecord,
    "school_name" | "school_address" | "school_phone"
  > | null;
  actorId: string;
  downloadTemplateFromDrive: (driveFileId: string) => Promise<Uint8Array>;
  allocateNextSequence: (params: {
    scopeKey: string;
    year: number;
  }) => Promise<number>;
  resolveArchiveDriveFolder: (params: {
    archiveFolderId: string | null;
    year: number;
  }) => Promise<{
    accessToken: string;
    driveFolderId: string;
    resolvedArchiveFolderId: string | null;
  }>;
  uploadGeneratedDocx: (params: {
    accessToken: string;
    name: string;
    mimeType: string;
    content: Uint8Array;
    parentDriveFolderId: string;
  }) => Promise<{ id: string }>;
  deleteFromDrive: (params: {
    accessToken: string;
    driveFileId: string;
  }) => Promise<void>;
  persistFinalizedLetter: (payload: {
    letterId: string;
    isNewRecord: boolean;
    templateId: string;
    templateNameSnapshot: string;
    templateCodeSnapshot: string;
    letterNumber: string;
    sequenceNumber: number;
    sequenceYear: number;
    letterDate: string;
    recipientName: string;
    subject: string;
    formData: Record<string, string>;
    generatedDriveFileId: string;
    generatedFilename: string;
    generatedFileSizeBytes: number;
    archiveFolderId: string | null;
    actorId: string;
    finalizedAt: string;
  }) => Promise<{ error: string | null }>;
  writeAuditLog: (entry: {
    action: string;
    entityId: string;
    folderId: string | null;
    metadata: Record<string, unknown>;
  }) => Promise<void>;
}

export async function executeLetterFinalizationWithCompensation(
  deps: FinalizeLetterWorkflowDeps
): Promise<{
  letterId: string;
  letterNumber: string;
  generatedFilename: string;
}> {
  const missingMsg = validateRequiredTemplateInputs(
    deps.template.placeholders,
    deps.formData
  );
  if (missingMsg) {
    throw new LetterWorkflowError(missingMsg, 400);
  }

  const templateBytes = await deps.downloadTemplateFromDrive(
    deps.template.drive_file_id
  );
  const { year } = parseIsoDateParts(deps.letterDate);

  // Alokasi nomor urut secara atomik di PostgreSQL sebelum render DOCX
  const sequenceNumber = await deps.allocateNextSequence({
    scopeKey: "GLOBAL",
    year,
  });

  const letterNumber = formatLetterNumberFromPattern({
    pattern: deps.template.number_pattern,
    sequenceNumber,
    templateCode: deps.template.code,
    letterDate: deps.letterDate,
  });

  const renderData = buildMergedLetterRenderData({
    formData: deps.formData,
    schoolSettings: deps.schoolSettings,
    letterDate: deps.letterDate,
    letterNumber,
  });

  const renderedDocx = renderDocxFromTemplate(templateBytes, renderData);
  const { recipientName, subject } = deriveRecipientAndSubject(
    deps.formData,
    deps.template.name
  );
  const generatedFilename = buildGeneratedLetterFilename(
    letterNumber,
    recipientName
  );

  const { accessToken, driveFolderId, resolvedArchiveFolderId } =
    await deps.resolveArchiveDriveFolder({
      archiveFolderId: deps.archiveFolderId,
      year,
    });

  const driveResult = await deps.uploadGeneratedDocx({
    accessToken,
    name: generatedFilename,
    mimeType: LETTER_TEMPLATE_MIME_TYPE,
    content: renderedDocx,
    parentDriveFolderId: driveFolderId,
  });

  const finalizedAt = new Date().toISOString();
  const { error: dbError } = await deps.persistFinalizedLetter({
    letterId: deps.letterId,
    isNewRecord: deps.isNewRecord,
    templateId: deps.template.id,
    templateNameSnapshot: deps.template.name,
    templateCodeSnapshot: deps.template.code,
    letterNumber,
    sequenceNumber,
    sequenceYear: year,
    letterDate: deps.letterDate,
    recipientName,
    subject,
    formData: deps.formData,
    generatedDriveFileId: driveResult.id,
    generatedFilename,
    generatedFileSizeBytes: renderedDocx.byteLength,
    archiveFolderId: resolvedArchiveFolderId,
    actorId: deps.actorId,
    finalizedAt,
  });

  if (dbError) {
    await deps
      .deleteFromDrive({
        accessToken,
        driveFileId: driveResult.id,
      })
      .catch(() => undefined);

    throw new LetterWorkflowError(
      `Gagal menyimpan arsip surat ke database (${dbError}). Berkas sementara di Google Drive telah dibersihkan.`,
      500
    );
  }

  await deps.writeAuditLog({
    action: "letter.finalize",
    entityId: deps.letterId,
    folderId: resolvedArchiveFolderId,
    metadata: {
      letterNumber,
      templateCode: deps.template.code,
      templateName: deps.template.name,
      recipientName,
      generatedFilename,
    },
  });

  return {
    letterId: deps.letterId,
    letterNumber,
    generatedFilename,
  };
}
