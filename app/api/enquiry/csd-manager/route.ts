import { connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { hasColumns, kindSet } from "@/lib/access/columns";
import { addCheckItem, csdManager, managerState } from "@/lib/tender/csd-manager";
import { ownRefusal } from "@/lib/tender/own";
import { prismaDb } from "@/lib/tender/sql";

// The CSD Manager (Deepak, 22-Dec-26; lib/tender/csd-manager.ts).
// GET ?item=<id>: the line's latest token and the Manager's checklist points added after mistakes.
// POST { item, answers }: the Manager asks what is still open (a clarification token), or instructs the CSD Executive to draw and
// checks the drawing (RELEASED / SENT BACK). POST { mistake, token? }: a mistake found on a CSD is added to the checklist.
export const maxDuration = 120;

async function gate(item: string | null) {
  const user = (await auth())?.user;
  if (!user) return { refused: Response.json({ error: "Sign in first" }, { status: 401 }) };
  if (!hasColumns(user, kindSet("CSD")!)) return { refused: Response.json({ error: "Not authorized: these columns are not given to you." }, { status: 403 }) };
  if (item) { const r = await ownRefusal(prismaDb(db), user, { item }); if (r) return { refused: r }; }
  return { user };
}

export async function GET(request: Request) {
  await connection();
  const item = new URL(request.url).searchParams.get("item");
  if (!item || !/^\d+$/.test(item)) return Response.json({ error: "Give item" }, { status: 400 });
  const g = await gate(item);
  if (g.refused) return g.refused;
  return Response.json(await managerState(prismaDb(db), item));
}

export async function POST(request: Request) {
  await connection();
  const body = (await request.json().catch(() => null)) as { item?: unknown; answers?: unknown; mistake?: unknown; token?: unknown } | null;
  if (body?.mistake !== undefined) {
    const g = await gate(null);
    if (g.refused) return g.refused;
    const r = await addCheckItem(prismaDb(db), g.user, body.mistake, body.token);
    return r.ok ? Response.json(r) : Response.json({ error: r.error }, { status: r.status });
  }
  const item = body?.item == null ? null : String(body.item);
  if (!item || !/^\d+$/.test(item)) return Response.json({ error: "Give item" }, { status: 400 });
  const g = await gate(item);
  if (g.refused) return g.refused;
  try {
    const r = await csdManager(prismaDb(db), g.user, item, body?.answers);
    return r.ok ? Response.json(r) : Response.json({ error: r.error }, { status: r.status });
  } catch (e) {
    console.error("[CSD Manager]", e);
    return Response.json({ error: "The CSD Manager could not finish. Try again." }, { status: 500 });
  }
}
