import { auth } from "@/auth";
import { can } from "@/lib/access/roles";
import { attachment, htmlPdf } from "@/lib/cards/pdf";
import { db } from "@/lib/db";
import { costingPdfHtml } from "@/lib/tender/costing/pdf-html";
import { prismaDb } from "@/lib/tender/costing/prisma-db";
import { readCostingRuns } from "@/lib/tender/costing/run";

export const maxDuration = 60;

/** GET /api/costing-run/<id>/pdf: the costing run as a PDF (user, 16-Dec-26). Same access as its Excel. next.config.ts traces Chromium for this path. */
export async function GET(_request: Request, { params }: { params: Promise<{ runId: string }> }) {
  const user = (await auth())?.user;
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });
  if (!can(user, "view.costing")) return Response.json({ error: "Not allowed" }, { status: 403 });
  const { runId } = await params;
  if (!/^\d+$/.test(runId)) return Response.json({ error: "Invalid run id" }, { status: 400 });
  try {
    const [run] = await readCostingRuns(prismaDb(db), "id", runId);
    if (!run) return Response.json({ error: "Costing run not found" }, { status: 404 });
    return new Response(new Uint8Array(await htmlPdf(costingPdfHtml(run))), { headers: { "Content-Type": "application/pdf", "Content-Disposition": attachment(`AI costing - ${run.docket_no} R${run.revision}.pdf`), "Cache-Control": "private, no-store" } });
  } catch (e) {
    console.error("[CostingRunPdf]", e);
    return Response.json({ error: "The PDF could not be made. Try again." }, { status: 500 });
  }
}
