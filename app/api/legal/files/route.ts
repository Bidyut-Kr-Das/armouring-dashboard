import { auth } from "@/auth";
import { changedOutside } from "@/lib/cached";
import { db } from "@/lib/db";
import { putInFolder } from "@/lib/drive/oauth-drive";
import { mayEdit } from "@/lib/legal/rules";

export const maxDuration = 120;

const MAX_FILES = 10;
const MAX_BYTES = 20 * 1024 * 1024;

// Legal (MD, 21-Dec-26): files added to a card go to the Legal folder in Google Drive (LEGAL_DRIVE_FOLDER_ID, made by the app's own
// Drive login as the HR folder was: lib/drive/oauth-drive.ts) and their links onto the card. Who opens a file is the folder's
// own sharing in Drive: share it only with the people given Legal.
//   POST /api/legal/files?card=<id>   multipart: files (one or more)
export async function POST(req: Request) {
  if (!mayEdit((await auth())?.user)) return Response.json({ error: "You may not change Legal." }, { status: 403 });
  const id = new URL(req.url).searchParams.get("card") ?? "";
  const card = /^\d{1,18}$/.test(id) ? await db.legalCard.findUnique({ where: { id: BigInt(id) }, select: { id: true } }) : null;
  if (!card) return Response.json({ error: "This card is no longer there." }, { status: 404 });

  const files = (await req.formData().catch(() => null))?.getAll("files").filter((f): f is File => f instanceof File && f.size > 0) ?? [];
  if (!files.length) return Response.json({ error: "No file sent." }, { status: 400 });
  if (files.length > MAX_FILES) return Response.json({ error: `At most ${MAX_FILES} files at once.` }, { status: 400 });
  const big = files.find((f) => f.size > MAX_BYTES);
  if (big) return Response.json({ error: `${big.name} is over 20 MB.` }, { status: 400 });

  const folder = process.env.LEGAL_DRIVE_FOLDER_ID?.trim();
  if (!folder) return Response.json({ error: "The Legal Drive folder is not set yet (LEGAL_DRIVE_FOLDER_ID)." }, { status: 503 });
  try {
    for (const f of files) {
      const name = f.name.replace(/[#\t\r\n]+/g, " ").trim() || "file";
      const link = `${await putInFolder(folder, name, Buffer.from(await f.arrayBuffer()), f.type || "application/octet-stream", `Legal card ${id}`)}#${name}`;
      // one by one, in the database: a failed file does not lose the ones before it, and two people's files are both kept
      await db.$executeRaw`UPDATE legal_card SET attachments = attachments || ${[link]}::text[], updated_at = now() WHERE id = ${card.id}`;
    }
    return Response.json({ ok: true });
  } catch (e) {
    console.error("[legal] upload", e);
    return Response.json({ error: "Could not put every file in Google Drive." }, { status: 502 });
  } finally {
    changedOutside();
  }
}
