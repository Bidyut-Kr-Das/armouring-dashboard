import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { sameSecret } from "@/lib/tender/sync/job-auth";

// The workers' webhooks (/api/tender-desk/webhook/*) carry no session (lib/access/pages.ts JOB_APIS). The old app left them
// open; here the caller must show a secret it already holds: one of the client ids we send it in each job (x-client-id
// or X-Webhook-Client-Id header, or client_id in the body or in data), or EXTERNAL_API_KEY / AUTOMATION_V2_WEBHOOK_SECRET / JOB_SECRET as Bearer,
// x-api-key or x-webhook-secret. No secret set = closed.
const CLIENT_IDS = [
  "TENDER_AGENT_CLIENT_ID",
  "TENDER_AGENT_RELEVANCE_CLIENT_ID",
  "TENDER_AGENT_INGESTION_CLIENT_ID",
  "TENDER_AGENT_INTELLIGENCE_CLIENT_ID",
  "TENDER_AGENT_FEEDBACK_CLIENT_ID",
  "TENDER_AGENT_PERFORMANCE_CERT_CLIENT_ID",
  "TENDER_AUTOMATION_AUTOMATION_CLIENT_ID",
  "TENDER_AUTOMATION_PARSING_CLIENT_ID",
  "TENDER_AUTOMATION_SYNC_CLIENT_ID",
];
const KEYS = ["EXTERNAL_API_KEY", "AUTOMATION_V2_WEBHOOK_SECRET", "JOB_SECRET"];

const matches = (given: unknown, names: string[]) =>
  typeof given === "string" && names.some((n) => sameSecret(given.trim(), process.env[n]));

export async function workerAuthorized(req: Request): Promise<boolean> {
  const h = req.headers;
  const bearer = h.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if ([bearer, h.get("x-api-key"), h.get("x-webhook-secret")].some((v) => matches(v, KEYS))) return true;
  // tender-agent and tender-automation send X-Webhook-Client-Id (their webhook_dispatch / dispatch.py) with every event.
  if ([h.get("x-client-id"), h.get("x-webhook-client-id")].some((v) => matches(v, CLIENT_IDS))) return true;
  const body = await req.clone().json().catch(() => null);
  return matches(body?.client_id, CLIENT_IDS) || matches(body?.data?.client_id, CLIENT_IDS);
}

/** Wraps a worker webhook handler: 401 unless the caller shows a worker secret (above). */
export function withWorkerAuth<C>(handler: (req: NextRequest, ctx: C) => Promise<Response>) {
  return async (req: NextRequest, ctx: C) =>
    (await workerAuthorized(req)) ? handler(req, ctx) : NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}
