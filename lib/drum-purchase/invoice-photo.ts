// Invoice photos of drum material arrivals (guide of 23-Dec-26, 7.5). Every uploaded file goes to Google Drive (user,
// 24-Dec-26): the photos are put in one Drive folder by the app's own Drive login (lib/drive/oauth-drive.ts, as the HR
// and Legal files are) and opened only through /api/purchase/drum/invoice, which checks Purchase access, so the folder
// need not be shared with anyone. The receipt stores the file's Drive link.
import { fileInfo, folderNamed, putInFolder } from "../drive/oauth-drive.ts";

export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
/** A server route on Vercel takes 4.5 MB at most; the browser makes the photo smaller first (lib/photo-shrink.ts). */
export const PHOTO_MAX_BYTES = 4 * 1024 * 1024;
const FOLDER = "Drum purchase invoice photos";

let folder: Promise<string> | undefined;
/** The folder: DRUM_DRIVE_FOLDER_ID (one the app's Drive login made), else the one named above in that login's Drive, made the first time. */
export const invoiceFolder = () =>
  (folder ??= (async () => process.env.DRUM_DRIVE_FOLDER_ID?.trim() || folderNamed(FOLDER))().catch((e) => {
    folder = undefined; // not kept: the next upload tries again
    throw e;
  }));

/** The Drive file id of a stored link (https://drive.google.com/open?id=...); null for anything else. */
export const driveId = (link: string | null | undefined) => /^https:\/\/drive\.google\.com\/open\?id=([\w-]{10,})$/.exec(link ?? "")?.[1] ?? null;

/** What the bytes are, from their first bytes: the type a browser sends is not taken on trust. */
export function photoType(b: Uint8Array): (typeof PHOTO_TYPES)[number] | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  const at = (i: number, s: string) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  return at(0, "RIFF") && at(8, "WEBP") ? "image/webp" : null;
}

/** One photo into the folder; returns its Drive link. */
export const putInvoicePhoto = async (name: string, bytes: Buffer, mimeType: string) => putInFolder(await invoiceFolder(), name, bytes, mimeType, "Drum material invoice photo (Purchase, Drum receipts)");

/** The link is a photo in the invoice folder: a link to any other file the app's Drive login holds (HR, Legal) is refused. */
export async function invoicePhotoOk(link: string) {
  const id = driveId(link);
  if (!id) return false;
  const [info, dir] = await Promise.all([fileInfo(id), invoiceFolder()]);
  return !!info && info.parents.includes(dir) && (PHOTO_TYPES as readonly string[]).includes(info.mimeType) && info.size <= PHOTO_MAX_BYTES;
}
