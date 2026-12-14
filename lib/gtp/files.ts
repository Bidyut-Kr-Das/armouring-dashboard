// The Excel files people upload for a docket: private Vercel Blob (BLOB_READ_WRITE_TOKEN), as the factory photos
// (lib/factory/photos.ts). The old app put them in Google Drive, open to anyone with the link (laser-gtp-generation lib/gdrive.ts).
// gtp_attachment.url holds the store pathname "gtp/<docket id>/<file>"; signed-in users get the file through /api/gtp/file.
import { del, get, head } from "@vercel/blob";

export const GTP_FILE_TYPES = [
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "application/octet-stream", // some browsers send no type for .xls
] as const;
export const GTP_FILE_MAX_BYTES = 25 * 1024 * 1024;
export const isExcelName = (name: string) => /\.xlsx?$/i.test(name);

export const gtpFilePrefix = (recordId: string) => `gtp/${recordId}/`;
/** "gtp/<docket id>/<file>.xlsx" -> its docket id; anything else (a Drive link, another folder of the store) -> null. */
export function parseGtpFilePath(pathname: string): { recordId: string } | null {
  const m = /^gtp\/([A-Za-z0-9_-]+)\/[^/]+\.xlsx?$/i.exec(pathname);
  return m ? { recordId: m[1] } : null;
}
export const isGtpFilePath = (url: string) => parseGtpFilePath(url) !== null;

/** Size and type of a stored file, or null when it is not in the store. */
export async function gtpFileInfo(pathname: string) {
  try {
    const h = await head(pathname);
    return { size: h.size, contentType: h.contentType };
  } catch {
    return null;
  }
}

export async function gtpFileBytes(pathname: string): Promise<Buffer> {
  const r = await get(pathname, { access: "private" });
  if (!r || r.statusCode !== 200) throw new Error("The file could not be read from the store.");
  return Buffer.from(await new Response(r.stream).arrayBuffer());
}

export async function gtpFileStream(pathname: string) {
  const r = await get(pathname, { access: "private" });
  return r && r.statusCode === 200 ? r : null;
}

export const removeGtpFile = (pathname: string) => del(pathname);
