"use server";

import { auth } from "@/auth";
import { deskSheet } from "@/lib/tender/sync/freshness";
import { runGsheetsSync } from "@/lib/tender/sync/gsheets";
import { changed } from "@/lib/cached";
import { allocateTenders } from "@/lib/tender/allocation";
import { db } from "@/lib/db";
import { mayWriteEnquiry, NO_ENQUIRY_WRITE } from "./_access";
import { mayOpenDocket, mayOpenItem, NOT_YOURS } from "@/lib/tender/own";
import { prismaDb, type Db } from "@/lib/tender/sql";
import { addItem, createEnquiry, formFields, picklistOptions, updateEnquiry, updateItem, type Values } from "@/lib/tender/enquiry-write";
import { annexMailFiles } from "@/lib/tender/mail-feed";
import { runMailIngest, runProcessOne } from "@/lib/tender/mail-ingest";

// Enquiry create / edit and enquiry-mail actions, ported from laser-tender actions/enquiryWrite.ts and actions/enquiryMail.ts.
// laser-tender let any signed-in user write; here: an enquiry or tender business role, or admin (lib/access/roles.ts).

export type EnquiryWriteResponse<T = unknown> = { success: boolean; data?: T; error?: string };
export type MailActionResponse = { success: boolean; message?: string; error?: string };

async function writer(): Promise<string> {
  const user = (await auth())?.user;
  if (!user?.email) throw new Error("Sign in required");
  if (!mayWriteEnquiry(user)) throw new Error(NO_ENQUIRY_WRITE);
  return user.email;
}

/** Stops a write to a docket, or an item line, this person may not open (lib/tender/own.ts). */
async function mine(d: Db, what: { docket: string } | { item: string }) {
  const user = (await auth())?.user;
  if (!("docket" in what ? await mayOpenDocket(d, user, what.docket) : await mayOpenItem(d, user, what.item))) throw new Error(NOT_YOURS);
}

// laser-tender actions/enquiryWrite.ts:14
function fail(err: unknown): { success: false; error: string } {
  if ((err as { code?: string })?.code === "42P01") return { success: false, error: "The enquiry tables are not deployed in this database yet." };
  const error = err instanceof Error ? err.message : "An unexpected server error occurred.";
  if (error !== "Sign in required") console.error("[EnquiryWrite] Error:", err);
  return { success: false, error };
}

// laser-tender actions/enquiryWrite.ts:22 (one pg client there; one prismaDb here, see lib/tender/sql.ts)
async function write<T>(fn: (db: Db, actor: string) => Promise<T>): Promise<EnquiryWriteResponse<T>> {
  try {
    const actor = await writer();
    const data = await fn(prismaDb(db), actor);
    changed();
    return { success: true, data };
  } catch (err) {
    return fail(err);
  }
}

/** The New enquiry dialog's form: read when it opens, not with every Enquiries page (the lists are ~6,000 names, ~320 KB). */
export async function newEnquiryFormAction() {
  try {
    await writer();
    const fields = formFields("sales_enquiry");
    return { success: true as const, fields, options: await picklistOptions(prismaDb(db), fields.flatMap((f) => (f.picklist ? [f.picklist] : []))) };
  } catch (err) {
    return fail(err);
  }
}

// laser-tender actions/enquiryWrite.ts:36-50
export async function createEnquiryAction(values: Values) {
  return write(async (d, actor) => {
    const made = await createEnquiry(d, values, actor);
    await allocateTenders(db, "allocation rule").catch((e) => console.error("[Allocation]", e)); // allocated as it comes (Puja, 17-Dec-26); else the 5-minute job does it
    return made;
  });
}
export async function updateEnquiryAction(docketNo: string, values: Values) {
  return write(async (d, actor) => { await mine(d, { docket: String(docketNo) }); return updateEnquiry(d, String(docketNo), values, actor); });
}
export async function addItemAction(docketNo: string, values: Values) {
  return write(async (d, actor) => { await mine(d, { docket: String(docketNo) }); return addItem(d, String(docketNo), values, actor); });
}
export async function updateItemAction(id: string, values: Values) {
  return write(async (d, actor) => { await mine(d, { item: String(id) }); return updateItem(d, String(id), values, actor); });
}

// ---------------------------------------------------------------- enquiry mails (laser-tender actions/enquiryMail.ts)
// laser-tender actions/enquiryMail.ts:11. Nothing here sends anything to anyone: it reads the feed and writes our own tables.
async function act(fn: (actor: string) => Promise<string>): Promise<MailActionResponse> {
  try {
    const actor = await writer();
    const message = await fn(actor);
    changed();
    return { success: true, message };
  } catch (err) {
    if ((err as { code?: string })?.code === "42P01") return { success: false, error: "Not available yet: the enquiry_mail table is not deployed in this database." };
    const error = err instanceof Error ? err.message : "An unexpected server error occurred.";
    if (error !== "Sign in required") console.error("[EnquiryMail] Error:", err);
    return { success: false, error };
  }
}

// laser-tender actions/enquiryMail.ts:26
export async function checkMailNowAction() {
  return act(async () => {
    const r = await runMailIngest(db);
    const parts = [`${r.stored} new mail${r.stored === 1 ? "" : "s"}`, `${r.linked} linked`, `${r.created} enquir${r.created === 1 ? "y" : "ies"} created`, `${r.review} to review`];
    if (r.waiting) parts.push(`${r.waiting} waiting${r.ai ? " for the next run" : " (no AI key set)"}`);
    if (r.paired.length) parts.push(`${r.paired.length} paired with a Smartsheet docket`);
    if (r.errors.length) parts.push(`${r.errors.length} error${r.errors.length === 1 ? "" : "s"}: ${r.errors[0]}`);
    return parts.join(", ");
  });
}

/** laser-tender actions/enquiryMail.ts:38. Read the mail (again) and create its enquiry, even where the AI advised review. */
export async function createFromMailAction(threadId: string) {
  return act(async (actor) => {
    const r = await runProcessOne(db, String(threadId), true);
    if (!r.docketNo) throw new Error(r.reason);
    await db.$executeRawUnsafe("UPDATE enquiry_mail SET decided_by = $2 WHERE thread_id = $1", String(threadId), actor);
    return `Created ${r.docketNo}`;
  });
}

// laser-tender actions/enquiryMail.ts:47
export async function linkMailAction(threadId: string, docketNo: string) {
  return act(async (actor) => {
    const docket = String(docketNo ?? "").trim();
    if (!docket) throw new Error("Enter the docket number to link to");
    await mine(prismaDb(db), { docket });
    const [found] = await db.$queryRawUnsafe<{ docket_no: string }[]>("SELECT docket_no FROM enquiry WHERE btrim(docket_no) = $1 AND deleted_at IS NULL", docket);
    if (!found) throw new Error(`Enquiry ${docket} was not found`);
    const r = await db.$queryRawUnsafe<unknown[]>(
      `UPDATE enquiry_mail SET status = 'linked', docket_no = $2, reason = $3, decided_by = $4, updated_at = now()
      WHERE thread_id = $1 AND status IN ('new', 'review', 'ignored') RETURNING thread_id`,
      String(threadId), found.docket_no, `linked by ${actor}`, actor,
    );
    if (!r[0]) throw new Error("This mail is already linked or has an enquiry");
    await annexMailFiles(prismaDb(db));
    return `Linked to ${found.docket_no}`;
  });
}

// laser-tender actions/enquiryMail.ts:60
export async function ignoreMailAction(threadId: string) {
  return act(async (actor) => {
    const r = await db.$queryRawUnsafe<unknown[]>(
      `UPDATE enquiry_mail SET status = 'ignored', reason = $2, decided_by = $3, updated_at = now()
      WHERE thread_id = $1 AND status IN ('new', 'review') RETURNING thread_id`,
      String(threadId), `ignored by ${actor}`, actor,
    );
    if (!r[0]) throw new Error("Only a mail that is waiting or in review can be ignored");
    return "Ignored";
  });
}

/** "Sync" on a desk page read from a Google Sheet (user, 18-Dec-26): that page's sheet is copied now. The sheet is only read, so any signed-in user may. */
export async function syncSheetAction(table: string): Promise<{ success: boolean; text: string }> {
  if (!(await auth())?.user) return { success: false, text: "Sign in first." };
  const key = deskSheet(table);
  if (!key) return { success: false, text: "This page is not read from a Google Sheet." };
  const r = await runGsheetsSync(prismaDb(db, 300_000), key);
  changed();
  return r.failed.length ? { success: false, text: `Sheet: ${r.tabs} tabs copied, failed: ${r.failed.join(", ")}.${r.failed.some((f) => f.includes("/")) ? ` The sheet must be shared with ${process.env.TENDER_GOOGLE_CLIENT_EMAIL} (Viewer).` : ""}` } : { success: true, text: `Sheet refreshed: ${r.tabs} tabs.` };
}
