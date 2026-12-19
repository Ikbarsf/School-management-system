const DRIVE_FILES_ENDPOINT = "https://www.googleapis.com/drive/v3/files";
const DRIVE_UPLOAD_ENDPOINT =
  "https://www.googleapis.com/upload/drive/v3/files";
const FOLDER_MIME_TYPE = "application/vnd.google-apps.folder";
const DEFAULT_APP_ROOT_NAME = "Sistem Administrasi Sekolah";

export class GoogleDriveApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "GoogleDriveApiError";
    this.status = status;
  }
}

export interface DriveFileMetadata {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  parents?: string[];
  trashed?: boolean;
}

async function parseDriveError(
  res: Response,
  fallback: string
): Promise<never> {
  const json = (await res.json().catch(() => ({}))) as {
    error?: { message?: string };
  };
  const detail = json.error?.message ?? fallback;
  throw new GoogleDriveApiError(detail, res.status);
}

export async function getDriveFileMetadata({
  accessToken,
  driveFileId,
  fetchImpl = fetch,
}: {
  accessToken: string;
  driveFileId: string;
  fetchImpl?: typeof fetch;
}): Promise<DriveFileMetadata | null> {
  const url = `${DRIVE_FILES_ENDPOINT}/${encodeURIComponent(
    driveFileId
  )}?fields=id,name,mimeType,size,parents,trashed`;

  const res = await fetchImpl(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  if (res.status === 404) {
    return null;
  }

  if (!res.ok) {
    await parseDriveError(res, "Gagal mengambil metadata berkas Google Drive.");
  }

  return (await res.json()) as DriveFileMetadata;
}

export async function createDriveFolder({
  accessToken,
  name,
  parentDriveFolderId,
  fetchImpl = fetch,
}: {
  accessToken: string;
  name: string;
  parentDriveFolderId?: string | null;
  fetchImpl?: typeof fetch;
}): Promise<DriveFileMetadata> {
  const payload: {
    name: string;
    mimeType: string;
    parents?: string[];
  } = {
    name,
    mimeType: FOLDER_MIME_TYPE,
  };

  if (parentDriveFolderId) {
    payload.parents = [parentDriveFolderId];
  }

  const res = await fetchImpl(
    `${DRIVE_FILES_ENDPOINT}?fields=id,name,mimeType,parents,trashed`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      cache: "no-store",
    }
  );

  if (!res.ok) {
    await parseDriveError(res, "Gagal membuat folder di Google Drive.");
  }

  return (await res.json()) as DriveFileMetadata;
}

export async function ensureAppRootFolder({
  accessToken,
  existingRootFolderId,
  rootFolderName = DEFAULT_APP_ROOT_NAME,
  fetchImpl = fetch,
}: {
  accessToken: string;
  existingRootFolderId?: string | null;
  rootFolderName?: string;
  fetchImpl?: typeof fetch;
}): Promise<DriveFileMetadata> {
  if (existingRootFolderId) {
    const existing = await getDriveFileMetadata({
      accessToken,
      driveFileId: existingRootFolderId,
      fetchImpl,
    });

    if (
      existing &&
      !existing.trashed &&
      existing.mimeType === FOLDER_MIME_TYPE
    ) {
      return existing;
    }
  }

  return createDriveFolder({
    accessToken,
    name: rootFolderName,
    parentDriveFolderId: null,
    fetchImpl,
  });
}

export async function uploadDriveFile({
  accessToken,
  name,
  mimeType,
  content,
  parentDriveFolderId,
  fetchImpl = fetch,
}: {
  accessToken: string;
  name: string;
  mimeType: string;
  content: Uint8Array;
  parentDriveFolderId: string;
  fetchImpl?: typeof fetch;
}): Promise<DriveFileMetadata> {
  const boundary = `school_admin_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 10)}`;

  const metadataPart = JSON.stringify({
    name,
    parents: [parentDriveFolderId],
  });

  const encoder = new TextEncoder();
  const preamble = encoder.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadataPart}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`
  );
  const epilogue = encoder.encode(`\r\n--${boundary}--`);

  const multipartBody = new Uint8Array(
    preamble.length + content.length + epilogue.length
  );
  multipartBody.set(preamble, 0);
  multipartBody.set(content, preamble.length);
  multipartBody.set(epilogue, preamble.length + content.length);

  const res = await fetchImpl(
    `${DRIVE_UPLOAD_ENDPOINT}?uploadType=multipart&fields=id,name,mimeType,size,parents,trashed`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
      cache: "no-store",
    }
  );

  if (!res.ok) {
    await parseDriveError(res, "Gagal mengunggah berkas ke Google Drive.");
  }

  return (await res.json()) as DriveFileMetadata;
}

export async function downloadDriveFile({
  accessToken,
  driveFileId,
  fetchImpl = fetch,
}: {
  accessToken: string;
  driveFileId: string;
  fetchImpl?: typeof fetch;
}): Promise<Response> {
  const url = `${DRIVE_FILES_ENDPOINT}/${encodeURIComponent(
    driveFileId
  )}?alt=media`;

  const res = await fetchImpl(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  if (!res.ok) {
    await parseDriveError(res, "Gagal mengunduh berkas dari Google Drive.");
  }

  return res;
}

export async function deleteDriveFile({
  accessToken,
  driveFileId,
  fetchImpl = fetch,
}: {
  accessToken: string;
  driveFileId: string;
  fetchImpl?: typeof fetch;
}): Promise<void> {
  const url = `${DRIVE_FILES_ENDPOINT}/${encodeURIComponent(driveFileId)}`;

  const res = await fetchImpl(url, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  if (res.status === 404) {
    return;
  }

  if (!res.ok) {
    await parseDriveError(res, "Gagal menghapus berkas di Google Drive.");
  }
}

export async function renameDriveFile({
  accessToken,
  driveFileId,
  newName,
  fetchImpl = fetch,
}: {
  accessToken: string;
  driveFileId: string;
  newName: string;
  fetchImpl?: typeof fetch;
}): Promise<DriveFileMetadata> {
  const url = `${DRIVE_FILES_ENDPOINT}/${encodeURIComponent(
    driveFileId
  )}?fields=id,name,mimeType,size,parents,trashed`;

  const res = await fetchImpl(url, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ name: newName }),
    cache: "no-store",
  });

  if (!res.ok) {
    await parseDriveError(
      res,
      "Gagal mengubah nama berkas atau folder di Google Drive."
    );
  }

  return (await res.json()) as DriveFileMetadata;
}

export async function moveDriveFile({
  accessToken,
  driveFileId,
  addParentId,
  removeParentIds,
  fetchImpl = fetch,
}: {
  accessToken: string;
  driveFileId: string;
  addParentId: string;
  removeParentIds: string[];
  fetchImpl?: typeof fetch;
}): Promise<DriveFileMetadata> {
  const params = new URLSearchParams({
    addParents: addParentId,
    fields: "id,name,mimeType,size,parents,trashed",
  });
  if (removeParentIds.length > 0) {
    params.set("removeParents", removeParentIds.join(","));
  }

  const url = `${DRIVE_FILES_ENDPOINT}/${encodeURIComponent(
    driveFileId
  )}?${params.toString()}`;

  const res = await fetchImpl(url, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  if (!res.ok) {
    await parseDriveError(
      res,
      "Gagal memindahkan berkas ke folder tujuan di Google Drive."
    );
  }

  return (await res.json()) as DriveFileMetadata;
}

function escapeDriveQueryLiteral(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll("'", "\\'");
}

export async function ensureDriveChildFolder({
  accessToken,
  parentDriveFolderId,
  folderName,
  fetchImpl = fetch,
}: {
  accessToken: string;
  parentDriveFolderId: string;
  folderName: string;
  fetchImpl?: typeof fetch;
}): Promise<DriveFileMetadata> {
  const q = [
    `'${escapeDriveQueryLiteral(parentDriveFolderId)}' in parents`,
    `name = '${escapeDriveQueryLiteral(folderName)}'`,
    `mimeType = '${FOLDER_MIME_TYPE}'`,
    `trashed = false`,
  ].join(" and ");

  const params = new URLSearchParams({
    q,
    pageSize: "1",
    fields: "files(id,name,mimeType,parents,trashed)",
  });

  const res = await fetchImpl(`${DRIVE_FILES_ENDPOINT}?${params.toString()}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  if (res.ok) {
    const json = (await res.json()) as { files?: DriveFileMetadata[] };
    const found = json.files?.[0];
    if (found && !found.trashed) {
      return found;
    }
  }

  return createDriveFolder({
    accessToken,
    name: folderName,
    parentDriveFolderId,
    fetchImpl,
  });
}
