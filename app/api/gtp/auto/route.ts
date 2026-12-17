import { after, connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { latestRun, runAuto, startAutoRun, viewBlock } from "@/lib/gtp/desk";
import { ownRefusal } from "@/lib/tender/own";
import { prismaDb } from "@/lib/tender/sql";

// AUTO GTP of one docket (laser-gtp-generation app/api/auto-gtp/route.ts). POST starts a run (edit.gtp right), GET is its progress.
// Reading the tender documents takes minutes; the work runs after the response (after()), inside this limit.
// shortcut: a run that needs longer than 300 s stops with its server and reads as failed after 10 minutes; move it to a queue if tenders need longer.
export const maxDuration = 300;

const out = (r: { ok: false; status: number; error: string }) => Response.json({ error: r.error }, { status: r.status });
const broken = (error: unknown) => {
  console.error("[AutoGTP]", error);
  return Response.json({ error: "AUTO GTP could not be read or started. If the GTP tables are not in this database yet, apply the GTP migration." }, { status: 500 });
};

export async function GET(request: Request) {
  await connection(); // per request: never run at build (it reads the session and the request)
  const no = viewBlock((await auth())?.user);
  if (no) return out(no);
  const recordId = new URL(request.url).searchParams.get("recordId");
  if (!recordId) return Response.json({ error: "Missing recordId" }, { status: 400 });
  try {
    const refused = await ownRefusal(prismaDb(db), (await auth())?.user, { record: recordId });
    if (refused) return refused;
    return Response.json({ run: await latestRun(prismaDb(db), recordId) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return broken(error);
  }
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  try {
    const refused = await ownRefusal(prismaDb(db), (await auth())?.user, { record: body?.recordId });
    if (refused) return refused;
    const started = await startAutoRun(prismaDb(db), (await auth())?.user, body?.recordId);
    if (!started.ok) return out(started);
    const { job } = started;
    if (job)
      after(async () => {
        // Loaded here: the run pulls in the AI and document readers, which a progress check does not need.
        const { buildDraft } = await import("@/lib/gtp/auto/run");
        await runAuto(prismaDb(db), job, buildDraft as never);
      });
    return Response.json({ run: started.run });
  } catch (error) {
    return broken(error);
  }
}
