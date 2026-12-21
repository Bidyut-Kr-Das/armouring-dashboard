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
