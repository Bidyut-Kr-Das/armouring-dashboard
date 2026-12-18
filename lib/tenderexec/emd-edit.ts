import "server-only";

import { prisma } from "@/lib/tenderexec/prisma";
import { withLog } from "@/lib/tenderexec/activity-logger";
import { TENDER_REASON_OPTIONS } from "@/lib/tenderexec/emdReasonOptions";
import { EMD_STATUS_OPTIONS } from "@/lib/tenderexec/emdStatusOptions";
import { triggerEmdEmailWebhook } from "@/lib/tenderexec/integrations/n8n";

// The EMD tracker's writes (the source's app/api/emd/[id] and [id]/send-email), shared by those routes
// (app/api/tender-desk/emd/...) and the tracker's cell saves (app/tender-desk/_emd/actions.ts).

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const badEmails = (v: string) => v.split(",").map((s) => s.trim()).filter(Boolean).filter((e) => !EMAIL_RE.test(e));
const fail = (message: string, status: number) => Object.assign(new Error(message), { status });

export const EMD_EDITABLE = ["reason", "contactEmailId", "contactNo", "status", "remarks", "tmNo", "docketNo", "bgNo"] as const;
export type EmdEditable = (typeof EMD_EDITABLE)[number];

async function updateEmdMergedFields(id: string, data: Partial<Record<EmdEditable, string | null>>) {
  const update: Partial<Record<EmdEditable, string | null>> = {};
  for (const field of EMD_EDITABLE) {
    if (data[field] === undefined) continue;
    let v = data[field] === "" || data[field] === null ? null : String(data[field]).trim() || null;
    if (field === "reason") {
      v = data.reason === "" ? null : (data.reason ?? null); // stored as chosen
      if (v !== null && !(TENDER_REASON_OPTIONS as readonly string[]).includes(v)) throw fail("Invalid reason option", 400);
    }
    if (field === "status" && v !== null) {
      v = v.toUpperCase();
      if (!(EMD_STATUS_OPTIONS as readonly string[]).includes(v)) throw fail("Invalid status option", 400);
    }
    if (field === "contactEmailId" && v !== null && badEmails(v).length) throw fail(`Invalid contact email(s): ${badEmails(v).join(", ")}`, 400);
    update[field] = v;
  }
  if (Object.keys(update).length === 0) throw fail("No fields to update", 400);
  if (!(await prisma.emdMerged.findUnique({ where: { id }, select: { id: true } }))) throw fail("Record to update does not exist", 404);
  return prisma.emdMerged.update({ where: { id }, data: update });
}

export const updateEmd = withLog(updateEmdMergedFields, (_result, id, data) => ({
  action: "UPDATE" as const,
  tableName: "EmdMerged",
  recordId: String(id),
  details: `Updated ${Object.keys(data).join(",")} on EmdMerged #${id}`,
}));

export type EmdMailPayload = { subject?: string; body?: string; html?: string; to?: string };

async function sendEmdMergedEmail(id: string, payload: EmdMailPayload | undefined) {
  const existing = await prisma.emdMerged.findUnique({ where: { id } });
  if (!existing) throw fail("Record to update does not exist", 404);
  if (!existing.reason) throw fail("Please select Tender Conclusion Reason before sending email", 400);
  const to = (payload?.to ?? existing.contactEmailId ?? "").trim();
  if (!to || badEmails(to).length || !to.split(",").some((s) => s.trim())) throw fail("Valid contact email(s) (to) is required - comma separated", 400);
  const tenderNo = existing.tenderNo || existing.tmNo || id;
  const subject = payload?.subject?.trim() || `Request for Release/Return of EMD - ${tenderNo}`;
  const html = payload?.html || payload?.body || existing.emailDraft || "";
  if (!html || html.trim().length < 10) throw fail("Email body/html is required", 400);
  const result = await triggerEmdEmailWebhook({ to, subject, body: payload?.body || html, html, reason: existing.reason, tenderNo, bgNo: existing.bgNo || null, id });
  if (!result.success) throw fail(result.message || "Failed to send email via N8N webhook", 502);
  return prisma.emdMerged.update({ where: { id }, data: { lastEmailSentAt: new Date(), lastEmailSent: subject, emailDraft: html } });
}

export const sendEmdEmail = withLog(sendEmdMergedEmail, (result, id, payload) => ({
  action: "UPDATE" as const,
  tableName: "EmdMerged",
  recordId: String(id),
  details: `Sent email for EmdMerged #${id} to="${payload?.to ?? ""}" emdType="${result.emdType ?? ""}"`,
}));

/** An error's HTTP status (set above), else 500. */
export const statusOf = (e: unknown) => (e as { status?: number })?.status ?? 500;
