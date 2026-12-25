import { after, connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { runAuto, viewBlock } from "@/lib/gtp/desk";
import { addGtpCheckItem, gtpManager, gtpManagerState } from "@/lib/gtp/manager";
import { ownRefusal } from "@/lib/tender/own";
import { prismaDb } from "@/lib/tender/sql";

// The GTP Manager (Deepak, 22-Dec-26; lib/gtp/manager.ts).
// GET ?recordId=: the record's latest token and the checklist points added after mistakes.
// POST { recordId, answers }: the Manager asks what is still open (a clarification token), instructs the GTP Executive (AUTO GTP)
// when there is no draft yet, or checks the draft (RELEASED / SENT BACK). POST { mistake, token? }: a mistake joins the checklist.
export const maxDuration = 300;

const out = (r: { status: number; error: string }) => Response.json({ error: r.error }, { status: r.status });

export async function GET(request: Request) {
  await connection();
  const user = (await auth())?.user;
  const no = viewBlock(user);
  if (no) return out(no);
  const recordId = new URL(request.url).searchParams.get("recordId");
  if (!recordId) return Response.json({ error: "Missing recordId" }, { status: 400 });
  const refused = await ownRefusal(prismaDb(db), user, { record: recordId });
  if (refused) return refused;
  return Response.json(await gtpManagerState(prismaDb(db), recordId), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  await connection();
  const user = (await auth())?.user;
  const body = (await request.json().catch(() => null)) as { recordId?: unknown; answers?: unknown; mistake?: unknown; token?: unknown } | null;
  if (body?.mistake !== undefined) {
    const r = await addGtpCheckItem(prismaDb(db), user, body.mistake, body.token);
    return r.ok ? Response.json(r) : out(r);
  }
  const refused = await ownRefusal(prismaDb(db), user, { record: body?.recordId });
  if (refused) return refused;
  try {
    const r = await gtpManager(prismaDb(db), user, body?.recordId, body?.answers);
    if (!r.ok) return out(r);
    if (r.stage === "EXECUTIVE") {
      const job = r.job;
      if (job) after(async () => {
        const { buildDraft } = await import("@/lib/gtp/auto/run");
        await runAuto(prismaDb(db), job, buildDraft as never);
      });
      return Response.json({ stage: r.stage, note: r.note });
    }
    return Response.json(r);
  } catch (e) {
    console.error("[GTP Manager]", e);
    return Response.json({ error: "The GTP Manager could not finish. Try again." }, { status: 500 });
  }
}
