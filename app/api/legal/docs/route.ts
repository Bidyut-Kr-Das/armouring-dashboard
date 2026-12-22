import { auth } from "@/auth";
import { canRead } from "@/lib/access/pages";
import { db } from "@/lib/db";
import { isCollection, listDocs, writeDoc } from "@/lib/legal/docs";
import { LEGAL, mayEdit } from "@/lib/legal/rules";

// Legal desk records (lib/legal/docs.ts), for the copy of the MD's Legal app at /legal/desk.
//   GET  /api/legal/docs?c=cards                     -> { docs: [{ id, data }] }
//   POST /api/legal/docs { path, op, data }          op: set | update | delete; change rights on Legal only
export async function GET(req: Request) {
  const user = (await auth())?.user;
  if (!canRead(user, LEGAL)) return Response.json({ error: "You may not open Legal." }, { status: 403 });
  const c = new URL(req.url).searchParams.get("c");
  if (!isCollection(c)) return Response.json({ error: "No such list." }, { status: 400 });
  return Response.json({ docs: await listDocs(db, c) }, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request) {
  const user = (await auth())?.user;
  if (!mayEdit(user)) return Response.json({ error: "You may not change Legal." }, { status: 403 });
  const b = (await req.json().catch(() => null)) as { path?: unknown; op?: unknown; data?: unknown } | null;
  const op = b?.op;
  if (op !== "set" && op !== "update" && op !== "delete") return Response.json({ error: "Unknown change." }, { status: 400 });
  try {
    await writeDoc(db, String(b?.path ?? ""), op, b?.data, user?.email ?? "web");
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Not saved." }, { status: 400 });
  }
}
