import { after, connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { runAuto } from "@/lib/gtp/desk";
import { requestDocketDrawings, requestDocketGtp, requestItemDocument, savedForDocket } from "@/lib/tender/item-docs";
import { hasColumns, kindSet } from "@/lib/access/columns";
import { ownRefusal } from "@/lib/tender/own";
import { prismaDb } from "@/lib/tender/sql";

// POST /api/enquiry/item-doc { itemId, kind: "GTP" | "CSD" | "DD" }: make one item line's document, on a click; on any
// line, required or not (user, 17-Dec-26). With kind CSD or DD, { docket } draws the docket's lines. { docket } in place of itemId: the GTP of every line of the docket that needs one, or of every line where none is marked required (user, 16 and 17-Dec-26). A GTP runs AUTO GTP for that ERP item after the response, as /api/gtp/auto does.
export const maxDuration = 300;

/** GET ?docket=: the saved CSD and drum drawing that fit each line of the docket (user, 16-Dec-26). Read only. */
export async function GET(request: Request) {
  await connection();
  const user = (await auth())?.user;
  if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });
  const docket = new URL(request.url).searchParams.get("docket") ?? "";
  const refused = await ownRefusal(prismaDb(db), user, { docket });
  if (refused) return refused;
  const saved = await savedForDocket(prismaDb(db), docket);
  // without the saved drawings of a column set not given to this reader (lib/access/columns.ts)
  for (const k of ["CSD", "DD"] as const) if (!hasColumns(user, kindSet(k)!)) for (const line of Object.values(saved)) delete line[k];
  return Response.json(saved);
}

/** The drawing's PDFs go to Drive after the answer, so the click does not wait for them (user, 16-Dec-26). */
async function toDrive(savedIds: (string | number)[]) {
  const [{ htmlPdf }, { drawingsFolder, putInDrive }, { uploadSaved }] = await Promise.all([import("@/lib/cards/pdf"), import("@/lib/tender/costing-files"), import("@/lib/tender/drawing-library")]);
  for (const id of savedIds) await uploadSaved(prismaDb(db), id as never, htmlPdf, async (name, bytes) => putInDrive(name, bytes, "Made by the Laser dashboard", await drawingsFolder()));
}

export async function POST(request: Request) {
  await connection();
  const body = await request.json().catch(() => ({}));
  try {
    const refused = await ownRefusal(prismaDb(db), (await auth())?.user, body?.docket ? { docket: body.docket } : { item: body?.itemId });
    if (refused) return refused;
    // a document of a column set not given to this reader (lib/access/columns.ts); { docket } without a kind makes GTPs
    const set = kindSet(body?.kind ?? "GTP");
    if (!set || !hasColumns((await auth())?.user, set)) return Response.json({ error: "Not authorized: these columns are not given to you." }, { status: 403 });
    if (body?.docket && (body.kind === "CSD" || body.kind === "DD")) {
      const r = await requestDocketDrawings(prismaDb(db), (await auth())?.user, body.docket, body.kind);
      if (!r.ok) return Response.json({ error: r.error }, { status: r.status });
      if (r.savedIds.length) after(() => toDrive([...new Set(r.savedIds)]));
      return Response.json({ lines: r.lines, note: r.note });
    }
    if (body?.docket) {
      const r = await requestDocketGtp(prismaDb(db), (await auth())?.user, body.docket);
      if (!r.ok) return Response.json({ error: r.error }, { status: r.status });
      after(async () => {
        const { buildDraft } = await import("@/lib/gtp/auto/run");
        await runAuto(prismaDb(db), r.job, buildDraft as never);
      });
      return Response.json({ status: "GENERATING", note: r.note, recordId: r.job.recordId, itemIds: r.itemIds });
    }
    const r = await requestItemDocument(prismaDb(db), (await auth())?.user, body?.itemId, body?.kind, body?.inputs);
    if (!r.ok) return Response.json({ error: r.error }, { status: r.status });
    const { job, savedId } = r;
    if (savedId) after(() => toDrive([savedId]));
    if (job)
      after(async () => {
        const { buildDraft } = await import("@/lib/gtp/auto/run");
        await runAuto(prismaDb(db), job, buildDraft as never);
      });
    return Response.json({ kind: r.kind, status: r.status, note: r.note, documentId: r.documentId, recordId: job?.recordId });
  } catch (error) {
    console.error("[ItemDoc]", error);
    return Response.json({ error: "The document could not be started." }, { status: 500 });
  }
}
