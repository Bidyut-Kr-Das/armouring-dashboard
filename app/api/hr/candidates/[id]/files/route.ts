import { auth } from "@/auth";
import { canWrite } from "@/lib/access/pages";
import { changedOutside } from "@/lib/cached";
import { db } from "@/lib/db";
import { putInFolder } from "@/lib/drive/oauth-drive";

export const maxDuration = 120;

const MAX_FILES = 10;
const MAX_BYTES = 20 * 1024 * 1024;

// HR > Recruitment (user, 21-Dec-26): files dropped on a candidate go to the HR folder in Google Drive (HR_DRIVE_FOLDER_ID, made by
// the app's own Drive login: lib/drive/oauth-drive.ts) and their links onto the candidate's attachments. The name follows the link after "#" so the page shows it.
//   POST /api/hr/candidates/<id>/files   multipart: files (one or more)
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!canWrite((await auth())?.user, "/hr")) return Response.json({ error: "You may not change candidates." }, { status: 403 });
  const { id } = await params;
  if (!/^\d+$/.test(id)) return Response.json({ error: "Unknown candidate." }, { status: 404 });
  const candidate = await db.hrCandidate.findUnique({ where: { id: BigInt(id) }, select: { id: true, name: true } });
  if (!candidate) return Response.json({ error: "Unknown candidate." }, { status: 404 });

  const files = (await req.formData().catch(() => null))?.getAll("files").filter((f): f is File => f instanceof File && f.size > 0) ?? [];
  if (!files.length) return Response.json({ error: "No file sent." }, { status: 400 });
  if (files.length > MAX_FILES) return Response.json({ error: `At most ${MAX_FILES} files at once.` }, { status: 400 });
  const big = files.find((f) => f.size > MAX_BYTES);
  if (big) return Response.json({ error: `${big.name} is over 20 MB.` }, { status: 400 });

  const folder = process.env.HR_DRIVE_FOLDER_ID?.trim();
  if (!folder) return Response.json({ error: "The HR Drive folder is not set (HR_DRIVE_FOLDER_ID)." }, { status: 503 });
  try {
    const links: string[] = [];
    for (const f of files) {
      const name = f.name.replace(/[#\t\r\n]+/g, " ").trim() || "file";
      const url = await putInFolder(folder, name, Buffer.from(await f.arrayBuffer()), f.type || "application/octet-stream", `HR candidate ${candidate.name ?? id} (${id})`);
      links.push(`${url}#${name}`);
    }
    // appended in the database, so files dropped at the same time from two screens are both kept
    await db.$executeRaw`UPDATE hr_candidate SET attachments = attachments || ${links}::text[], updated_at = now() WHERE id = ${candidate.id}`;
    changedOutside();
    return Response.json({ ok: true, links });
  } catch (e) {
    console.error("[HR] upload", e);
    return Response.json({ error: "Could not put the files in Google Drive." }, { status: 502 });
  }
}
