import { after, connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { runAuto } from "@/lib/gtp/desk";
import { requestItemDocument } from "@/lib/tender/item-docs";
import { prismaDb } from "@/lib/tender/sql";

// POST /api/enquiry/item-doc { itemId, kind: "GTP" | "CSD" | "DD" }: make one item line's document, on a click and only when the line
// needs it (Puja, 15-Dec-26). A GTP runs AUTO GTP for that ERP item after the response, as /api/gtp/auto does.
export const maxDuration = 300;

export async function POST(request: Request) {
  await connection();
  const body = await request.json().catch(() => ({}));
  try {
    const r = await requestItemDocument(prismaDb(db), (await auth())?.user, body?.itemId, body?.kind, body?.inputs);
    if (!r.ok) return Response.json({ error: r.error }, { status: r.status });
    const { job } = r;
    if (job)
      after(async () => {
        const { buildDraft } = await import("@/lib/gtp/auto/run");
        await runAuto(prismaDb(db), job, buildDraft as never);
      });
    return Response.json({ kind: r.kind, status: r.status, note: r.note, documentId: r.documentId });
  } catch (error) {
    console.error("[ItemDoc]", error);
    return Response.json({ error: "The document could not be started." }, { status: 500 });
  }
}
