import { PREVIEWABLE_MIME_TYPES } from "./config";
import type { ValidatedDocumentInput } from "./validation";
import type { AppRole, DocumentStatus } from "@/types/database";

export class DocumentAccessDeniedError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 403) {
    super(message);
    this.name = "DocumentAccessDeniedError";
    this.statusCode = statusCode;
  }
}

export class DocumentUploadPersistenceError extends Error {
  compensated: boolean;

  constructor(message: string, compensated: boolean) {
    super(message);
    this.name = "DocumentUploadPersistenceError";
    this.compensated = compensated;
  }
}

export interface UploadActor {
  id: string;
  fullName: string;
  role: AppRole;
}

export interface UploadWorkflowDeps {
  documentId: string;
  actor: UploadActor;
  folderId: string;
  description: string | null;
  validated: ValidatedDocumentInput;
  bytes: Uint8Array;
  ensureTargetDriveFolderId: () => Promise<{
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
  insertActiveDocument: (record: {
    id: string;
    folder_id: string;
    name: string;
    original_filename: string;
    description: string | null;
    drive_file_id: string;
    mime_type: string;
    file_extension: string;
    file_size_bytes: number;
    uploaded_by: string;
    status: "active";
  }) => Promise<{ error: string | null }>;
  insertFailedReconciliation: (record: {
    id: string;
    folder_id: string;
    name: string;
    original_filename: string;
    description: string | null;
    drive_file_id: string;
    mime_type: string;
    file_extension: string;
    file_size_bytes: number;
    uploaded_by: string;
    status: "upload_failed";
    failure_reason: string;
  }) => Promise<void>;
  writeAuditLog: (entry: {
    action: string;
    entityId: string;
    folderId: string;
    metadata: Record<string, unknown>;
  }) => Promise<void>;
}

export async function executeDocumentUploadWithCompensation(
  deps: UploadWorkflowDeps
): Promise<{
  documentId: string;
  name: string;
  originalFilename: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
}> {
  const { accessToken, driveFolderId } = await deps.ensureTargetDriveFolderId();

  const driveResult = await deps.uploadToDrive({
    accessToken,
    name: deps.validated.sanitizedOriginalFilename,
    mimeType: deps.validated.canonicalMimeType,
    content: deps.bytes,
    parentDriveFolderId: driveFolderId,
  });

  const { error: insertError } = await deps.insertActiveDocument({
    id: deps.documentId,
    folder_id: deps.folderId,
    name: deps.validated.displayName,
    original_filename: deps.validated.sanitizedOriginalFilename,
    description: deps.description,
    drive_file_id: driveResult.id,
    mime_type: deps.validated.canonicalMimeType,
    file_extension: deps.validated.extension,
    file_size_bytes: deps.validated.sizeBytes,
    uploaded_by: deps.actor.id,
    status: "active",
  });

  if (insertError) {
    let cleanupSucceeded = false;
    let cleanupErrorMsg = "";

    try {
      await deps.deleteFromDrive({
        accessToken,
        driveFileId: driveResult.id,
      });
      cleanupSucceeded = true;
    } catch (cleanupErr) {
      cleanupErrorMsg =
        cleanupErr instanceof Error
          ? cleanupErr.message
          : "Gagal menghapus file kompensasi di Drive.";
    }

    if (cleanupSucceeded) {
      throw new DocumentUploadPersistenceError(
        "Gagal menyimpan metadata dokumen ke database. Berkas sementara di Google Drive telah dibersihkan.",
        true
      );
    }

    const reason = `Metadata DB gagal (${insertError}); pembersihan Drive gagal (${cleanupErrorMsg})`;
    await deps
      .insertFailedReconciliation({
        id: deps.documentId,
        folder_id: deps.folderId,
        name: deps.validated.displayName,
        original_filename: deps.validated.sanitizedOriginalFilename,
        description: deps.description,
        drive_file_id: driveResult.id,
        mime_type: deps.validated.canonicalMimeType,
        file_extension: deps.validated.extension,
        file_size_bytes: deps.validated.sizeBytes,
        uploaded_by: deps.actor.id,
        status: "upload_failed",
        failure_reason: reason,
      })
      .catch(() => undefined);

    await deps
      .writeAuditLog({
        action: "document.upload_failed",
        entityId: deps.documentId,
        folderId: deps.folderId,
        metadata: {
          documentName: deps.validated.displayName,
          originalFilename: deps.validated.sanitizedOriginalFilename,
          driveFileId: driveResult.id,
          reason,
        },
      })
      .catch(() => undefined);

    throw new DocumentUploadPersistenceError(
      "Gagal menyimpan metadata dokumen dan pembersihan Google Drive gagal. Kejadian dicatat sebagai upload_failed untuk rekonsiliasi Admin.",
      false
    );
  }

  await deps.writeAuditLog({
    action: "document.upload",
    entityId: deps.documentId,
    folderId: deps.folderId,
    metadata: {
      documentName: deps.validated.displayName,
      originalFilename: deps.validated.sanitizedOriginalFilename,
      extension: deps.validated.extension,
      sizeBytes: deps.validated.sizeBytes,
    },
  });

  return {
    documentId: deps.documentId,
    name: deps.validated.displayName,
    originalFilename: deps.validated.sanitizedOriginalFilename,
    extension: deps.validated.extension,
    mimeType: deps.validated.canonicalMimeType,
    sizeBytes: deps.validated.sizeBytes,
  };
}

export interface DownloadableDocumentMeta {
  id: string;
  folder_id: string;
  name: string;
  original_filename: string;
  drive_file_id: string | null;
  mime_type: string;
  file_extension: string;
  file_size_bytes: number;
  status: DocumentStatus;
}

export async function executeAuthorizedDocumentDownload({
  document,
  canView,
  canDownload,
  canManage,
  mode,
  fetchDriveStream,
  writeAuditLog,
}: {
  document: DownloadableDocumentMeta | null;
  canView: boolean;
  canDownload: boolean;
  canManage: boolean;
  mode: "download" | "preview";
  fetchDriveStream: (driveFileId: string) => Promise<Response>;
  writeAuditLog: (
    action: "document.download" | "document.preview"
  ) => Promise<void>;
}): Promise<{
  driveResponse: Response;
  isInline: boolean;
  downloadFilename: string;
}> {
  if (!document) {
    throw new DocumentAccessDeniedError(
      "Dokumen tidak ditemukan atau Anda tidak memiliki izin melihatnya.",
      404
    );
  }

  if (document.status === "upload_failed" || !document.drive_file_id) {
    throw new DocumentAccessDeniedError(
      "Berkas dokumen ini belum tersedia karena unggahan sebelumnya gagal.",
      409
    );
  }

  if (document.status === "archived" && !canManage) {
    throw new DocumentAccessDeniedError(
      "Dokumen yang diarsipkan hanya dapat diakses oleh pengelola folder atau Admin.",
      403
    );
  }

  if (!canView && !canManage) {
    throw new DocumentAccessDeniedError(
      "Anda tidak memiliki izin melihat dokumen pada folder ini.",
      403
    );
  }

  if (!canDownload && !canManage) {
    throw new DocumentAccessDeniedError(
      "Anda hanya memiliki izin lihat dan tidak diizinkan mengunduh dokumen pada folder ini.",
      403
    );
  }

  const driveResponse = await fetchDriveStream(document.drive_file_id);

  const isInline =
    mode === "preview" && PREVIEWABLE_MIME_TYPES.has(document.mime_type);

  const hasExtInName = document.name
    .toLowerCase()
    .endsWith(`.${document.file_extension.toLowerCase()}`);
  const downloadFilename = hasExtInName
    ? document.name
    : `${document.name}.${document.file_extension}`;

  await writeAuditLog(isInline ? "document.preview" : "document.download");

  return {
    driveResponse,
    isInline,
    downloadFilename,
  };
}
