import { auth } from "@/auth";
import { db } from "@/lib/db";
import { mayOpenBoard, MD_BOARD_ONLY } from "@/lib/meeting/board";
import { meetingDocs } from "@/lib/meeting/docs";

// Meeting Board records (lib/meeting/docs.ts), for the board's own page. The MD only, read and write.
//   GET  /management/meeting/docs?c=briefs            -> { docs: [{ id, data }] }
//   POST /management/meeting/docs { path, op, data }  op: set | delete
export async function GET(req: Request) {
  if (!mayOpenBoard((await auth())?.user)) return Response.json({ error: MD_BOARD_ONLY }, { status: 403 });
  const c = new URL(req.url).searchParams.get("c");
  if (!meetingDocs.isCollection(c)) return Response.json({ error: "No such list." }, { status: 400 });
  try {
    return Response.json({ docs: await meetingDocs.listDocs(db, c) }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error("[meeting] docs", e);
    return Response.json({ error: "The board's records could not be read." }, { status: 503 });
  }
}

export async function POST(req: Request) {
  const user = (await auth())?.user;
  if (!mayOpenBoard(user)) return Response.json({ error: MD_BOARD_ONLY }, { status: 403 });
  const b = (await req.json().catch(() => null)) as { path?: unknown; op?: unknown; data?: unknown } | null;
  const op = b?.op;
  if (op !== "set" && op !== "delete") return Response.json({ error: "Unknown change." }, { status: 400 });
  try {
    await meetingDocs.writeDoc(db, String(b?.path ?? ""), op, b?.data, user?.email ?? "web");
    return Response.json({ ok: true });
  } catch (e) {
    console.error("[meeting] docs", e);
    return Response.json({ error: "Not saved." }, { status: 400 });
  }
}
