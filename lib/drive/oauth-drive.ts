import { Readable } from "node:stream";
import { google, type drive_v3 } from "googleapis";

// Google Drive as the Laser Workspace user signed in once for the app (GOOGLE_CREDENTIALS_JSON: the OAuth client,
// GOOGLE_TOKEN_JSON: its token with the refresh token). Its scope is drive.file: it writes only into folders it made itself,
// so a folder id set in env must be one this login created (the HR folder: README, data sources); a folder made by hand in Drive is refused.

let drive: drive_v3.Drive | undefined;

function client(): drive_v3.Drive {
  if (drive) return drive;
  const cred = process.env.GOOGLE_CREDENTIALS_JSON, tok = process.env.GOOGLE_TOKEN_JSON;
  if (!cred || !tok) throw new Error("GOOGLE_CREDENTIALS_JSON / GOOGLE_TOKEN_JSON are not set");
  const app = (JSON.parse(cred) as { installed?: { client_id: string; client_secret: string }; web?: { client_id: string; client_secret: string } });
  const id = app.installed ?? app.web;
  if (!id) throw new Error("GOOGLE_CREDENTIALS_JSON has no installed or web client");
  const auth = new google.auth.OAuth2(id.client_id, id.client_secret);
  auth.setCredentials({ refresh_token: (JSON.parse(tok) as { refresh_token: string }).refresh_token });
  return (drive = google.drive({ version: "v3", auth }));
}

/** One file into a folder; returns its link (https://drive.google.com/open?id=...). */
export async function putInFolder(folderId: string, name: string, bytes: Buffer, mimeType: string, description: string): Promise<string> {
  const res = await client().files.create({
    supportsAllDrives: true,
    requestBody: { name, parents: [folderId], description },
    media: { mimeType, body: Readable.from(bytes) },
    fields: "id",
  });
  if (!res.data.id) throw new Error("Drive returned no file id");
  return `https://drive.google.com/open?id=${res.data.id}`;
}

/**
 * Lets whoever holds the file's link read it, and returns the address its bytes download from: for a service outside the
 * app that fetches the file itself (the WhatsApp service, a document message). `link` is what putInFolder returned.
 */
export async function downloadLinkForAnyone(link: string): Promise<string> {
  const id = new URL(link).searchParams.get("id");
  if (!id) throw new Error("Not a Drive file link");
  await client().permissions.create({ fileId: id, supportsAllDrives: true, requestBody: { role: "reader", type: "anyone" } });
  return `https://drive.google.com/uc?export=download&id=${id}`;
}

const FOLDER = "application/vnd.google-apps.folder";

/**
 * The folder of that name made by this login; made the first time (the scope drive.file lists only what this login made).
 * shortcut: two first uploads at the same moment can each make one; the older is used from then on. Set the folder's id in env if that ever shows.
 */
export async function folderNamed(name: string): Promise<string> {
  const d = client();
  const found = await d.files.list({ q: `name = '${name.replace(/['\\]/g, "\\$&")}' and mimeType = '${FOLDER}' and trashed = false`, orderBy: "createdTime", pageSize: 1, fields: "files(id)" });
  const id = found.data.files?.[0]?.id ?? (await d.files.create({ requestBody: { name, mimeType: FOLDER }, fields: "id" })).data.id;
  if (!id) throw new Error("Drive returned no folder id");
  return id;
}

/** A file this login can see: the folders it is in, its type and size; null when it is not there (or in the bin). */
export async function fileInfo(id: string): Promise<{ parents: string[]; mimeType: string; size: number } | null> {
  try {
    const { data } = await client().files.get({ fileId: id, supportsAllDrives: true, fields: "mimeType,size,parents,trashed" });
    return data.trashed ? null : { parents: data.parents ?? [], mimeType: data.mimeType ?? "", size: Number(data.size ?? 0) };
  } catch {
    return null;
  }
}

/** The file's bytes and type, for a route that serves it after its own access check. */
export async function fileStream(id: string): Promise<{ stream: ReadableStream<Uint8Array>; type: string }> {
  const res = await client().files.get({ fileId: id, alt: "media", supportsAllDrives: true }, { responseType: "stream" });
  // The headers are a Headers object (not always the global class) or a plain one, by the client's version.
  const h = res.headers as unknown as { get?: (k: string) => string | null } & Record<string, unknown>;
  const type = typeof h?.get === "function" ? h.get("content-type") : h?.["content-type"];
  return { stream: Readable.toWeb(res.data as Readable) as ReadableStream<Uint8Array>, type: String(type ?? "").split(";")[0].trim() };
}
