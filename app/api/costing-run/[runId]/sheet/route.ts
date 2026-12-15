import { auth } from "@/auth";
import { can } from "@/lib/access/roles";
import { db } from "@/lib/db";
import { costingDriveSheet } from "@/lib/tender/costing/drive-sheet";
import { prismaDb } from "@/lib/tender/costing/prisma-db";

export const maxDuration = 60;

/** GET /api/costing-run/<id>/sheet: opens the run's Google Sheet (costing team's format), making it on the first open (Puja, 15-Dec-26). */
export async function GET(_request: Request, { params }: { params: Promise<{ runId: string }> }) {
  const user = (await auth())?.user;
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });
  if (!can(user, "view.costing")) return Response.json({ error: "Not allowed" }, { status: 403 });
  const { runId } = await params;
  if (!/^\d+$/.test(runId)) return Response.json({ error: "Invalid run id" }, { status: 400 });
  const r = await costingDriveSheet(prismaDb(db), runId);
  if ("url" in r) return Response.redirect(r.url, 302);
  if (!r.xlsx) return Response.json({ error: r.error }, { status: 404 });
  return new Response(new Uint8Array(r.xlsx), { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="${r.name}.xlsx"`, "X-Costing-Sheet-Note": r.error.slice(0, 200),
  } });
}
