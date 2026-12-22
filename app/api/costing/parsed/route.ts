import { db } from "@/lib/db";
import { callerAllowed, docketTokens, mapParsedCosting, type ParsedCosting } from "@/lib/tender/costing-parsed";

export const maxDuration = 60;

// laser-tender app/api/costing/parsed, same path (user, 21-Dec-26): the automation-v2 worker's callback for a costing sheet
// sent by POST /api/jobs/costing-parse. Envelope { event, data: { referenceNo, result | error } }:
//   file.parsed_success: the parsed fields onto the docket (lib/tender/costing-parsed.ts mapParsedCosting), found by its
//     docket no., else by its 5-digit number; only fields found are written.
//   file.parsed_failed: logged, nothing written.
// Caller: X-Webhook-Client-Id = AUTOMATION_V2_CLIENT_ID, or a valid signature (AUTOMATION_V2_WEBHOOK_SECRET). Answers 200 for
// anything understood (a docket not found too) so the worker does not retry; 500 only on our own failure (retryable).

async function saveOnDocket(docket: string, fields: ParsedCosting): Promise<string | null> {
  const data = { ...fields, lastSyncedAt: new Date() };
  const exact = await db.smartsheetTender.updateMany({ where: { docketNumber: docket }, data });
  if (exact.count) return docket;
  for (const token of docketTokens(docket)) {
    const hit = await db.smartsheetTender.findFirst({ where: { docketNumber: { contains: token, mode: "insensitive" } }, orderBy: { createdAt: "desc" }, select: { id: true, docketNumber: true } });
    if (hit) {
      await db.smartsheetTender.update({ where: { id: hit.id }, data });
      return hit.docketNumber ?? docket;
    }
  }
  return null;
}

export async function POST(req: Request) {
  const raw = await req.text().catch(() => null);
  if (raw === null) return Response.json({ ok: false, error: "Unable to read request body" }, { status: 400 });
  let body: { event?: unknown; client_id?: unknown; data?: { referenceNo?: unknown; result?: unknown; error?: unknown; client_id?: unknown } };
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return Response.json({ ok: false, error: "Expected a webhook envelope object" }, { status: 400 });
  if (!callerAllowed({ clientId: process.env.AUTOMATION_V2_CLIENT_ID, secret: process.env.AUTOMATION_V2_WEBHOOK_SECRET }, req.headers, body, raw))
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });

  const event = typeof body.event === "string" ? body.event : "";
  const data = body.data && typeof body.data === "object" ? body.data : {};
  const docket = String(data.referenceNo ?? "").trim();
  try {
    if (event.endsWith("_success")) {
      if (!docket) return Response.json({ ok: true, skipped: true, message: "No referenceNo" });
      const fields = mapParsedCosting(data.result);
      if (!Object.keys(fields).length) return Response.json({ ok: true, updated: false, message: "No costing fields to update" });
      const matched = await saveOnDocket(docket, fields);
      return matched ? Response.json({ ok: true, updated: true, docketNumber: docket, matchedDocket: matched }) : Response.json({ ok: true, updated: false, notFound: docket });
    }
    if (event.endsWith("_failed")) {
      console.error(`[CostingParsed] ${event} referenceNo=${docket || "-"} error=${String(data.error ?? "unknown")}`);
      return Response.json({ ok: true });
    }
    return Response.json({ ok: true, ignored: true, event });
  } catch (e) {
    console.error(`[CostingParsed] ${event} docket "${docket}"`, e);
    return Response.json({ ok: false, error: "could not save the parsed costing", retryable: true }, { status: 500 });
  }
}
