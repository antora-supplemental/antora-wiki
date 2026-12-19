import type { DbAdapter } from "../db/adapter.js";
import type { WikiEnv } from "../env.js";

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function storeMediaFile(
  db: DbAdapter,
  _env: WikiEnv,
  input: { filename: string; mimeType: string; bytes: Uint8Array; description?: string; uploadedBy?: string }
): Promise<{ filename: string; url: string; sizeBytes: number; backend: string }> {
  const cleanName = input.filename.replace(/[^\w.\-]/g, "_").replace(/^_+/, "") || `upload-${Date.now()}.bin`;
  if (input.bytes.byteLength > 2 * 1024 * 1024) {
    throw new Error("File exceeds 2 MB built-in DB limit. Configure Backblaze B2/S3 credentials for larger uploads.");
  }
  const b64 = uint8ToBase64(input.bytes);
  await db.execute(
    `INSERT INTO media_files (filename, mime_type, size_bytes, storage_backend, data_base64, description, uploaded_by)
     VALUES (?, ?, ?, 'db', ?, ?, ?)
     ON CONFLICT(filename) DO UPDATE SET
       mime_type = excluded.mime_type,
       size_bytes = excluded.size_bytes,
       data_base64 = excluded.data_base64,
       description = excluded.description,
       uploaded_by = excluded.uploaded_by`,
    [cleanName, input.mimeType || "application/octet-stream", input.bytes.byteLength, b64, input.description || "", input.uploadedBy || "Anonymous"]
  );
  return {
    filename: cleanName,
    url: `/files/${encodeURIComponent(cleanName)}`,
    sizeBytes: input.bytes.byteLength,
    backend: "db",
  };
}

export async function loadMediaFile(
  db: DbAdapter,
  filename: string
): Promise<{ mimeType: string; bytes: Uint8Array; sizeBytes: number } | null> {
  const row = await db.first<{ mime_type: string; data_base64: string | null; size_bytes: number }>(
    "SELECT mime_type, data_base64, size_bytes FROM media_files WHERE filename = ?",
    [filename]
  );
  if (!row || !row.data_base64) return null;
  return {
    mimeType: row.mime_type,
    bytes: base64ToUint8(row.data_base64),
    sizeBytes: row.size_bytes,
  };
}
