import { auth } from "@/auth";
import { can } from "@/lib/access/roles";
import { db } from "@/lib/db";
import { ownRefusal } from "@/lib/tender/own";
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
  const refused = await ownRefusal(prismaDb(db), user, { run: runId });
  if (refused) return refused;
  const r = await costingDriveSheet(prismaDb(db), runId);
  if ("url" in r) return Response.redirect(r.url, 302);
  // never a download (Puja, 16-Dec-26): when the Google Sheet cannot be written, the reason is shown
  const msg = ("error" in r ? r.error : "Sheet not available").replace(/: the sheet is downloaded instead/, "").replace(/[<>&]/g, "");
  return new Response(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>AI costing sheet</title></head><body style="font:14px Arial;padding:24px"><h3>The AI costing Google Sheet could not be opened</h3><p>${msg}</p><p>The sheet is not downloaded; tell the app team.</p></body></html>`,
    { status: 502, headers: { "Content-Type": "text/html; charset=utf-8" } });
}
