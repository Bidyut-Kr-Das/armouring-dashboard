import type { Prisma } from "@/lib/generated/prisma/client";
import { db } from "@/lib/db";
import { jobAuthorized, unauthorized } from "@/lib/tender/sync/job-auth";
import { parseErpEvent } from "@/lib/webhook/erp";

// ERP webhook (user, 16-Dec-26). Webhooks live under /api/webhook/<source>. Authorization: Bearer JOB_SECRET.
//   POST /api/webhook/erp?event=inspection_call | inspection_report_submission   body: the ERP entry as JSON
// The entry is saved as sent to webhook_events; the reply gives its id.
export async function POST(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const parsed = parseErpEvent(new URL(req.url).searchParams.get("event"), await req.json().catch(() => null));
  if ("error" in parsed) return Response.json({ ok: false, error: parsed.error }, { status: 400 });
  try {
    const row = await db.webhookEvent.create({
      data: { source: "erp", event: parsed.event, ref: parsed.ref, payload: parsed.payload as Prisma.InputJsonObject },
      select: { id: true },
    });
    return Response.json({ ok: true, id: String(row.id), event: parsed.event, ref: parsed.ref });
  } catch (e) {
    console.error("[Webhook] erp", e);
    return Response.json({ ok: false, error: "could not save the event" }, { status: 500 });
  }
}
