import { after, connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { runAuto } from "@/lib/gtp/desk";
import { requestDocketGtp, requestItemDocument, savedForDocket } from "@/lib/tender/item-docs";
import { prismaDb } from "@/lib/tender/sql";

// POST /api/enquiry/item-doc { itemId, kind: "GTP" | "CSD" | "DD" }: make one item line's document, on a click; a CSD or drum drawing only when the
// line needs it (Puja, 15-Dec-26), a GTP on any line (user, 17-Dec-26). { docket } in place of itemId: the GTP of every line of the docket that needs one, or of every line where none is marked required (user, 16 and 17-Dec-26). A GTP runs AUTO GTP for that ERP item after the response, as /api/gtp/auto does.
export const maxDuration = 300;

/** GET ?docket=: the saved CSD and drum drawing that fit each line of the docket (user, 16-Dec-26). Read only. */
export async function GET(request: Request) {
  await connection();
  if (!(await auth())?.user) return Response.json({ error: "Sign in first" }, { status: 401 });
  return Response.json(await savedForDocket(prismaDb(db), new URL(request.url).searchParams.get("docket") ?? ""));
}

export async function POST(request: Request) {
  await connection();
  const body = await request.json().catch(() => ({}));
  try {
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
    // the drawing's PDFs go to Drive after the answer, so the click does not wait for them (user, 16-Dec-26)
    if (savedId)
      after(async () => {
        const [{ htmlPdf }, { drawingsFolder, putInDrive }, { uploadSaved }] = await Promise.all([import("@/lib/cards/pdf"), import("@/lib/tender/costing-files"), import("@/lib/tender/drawing-library")]);
        await uploadSaved(prismaDb(db), savedId, htmlPdf, async (name, bytes) => putInDrive(name, bytes, "Made by the Laser dashboard", await drawingsFolder()));
      });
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
