"use server";

// laser-tender actions/tenders.ts:38-262 (the update* actions; enquiries are allocated by themselves, lib/tender/allocation.ts): same calls, our auth and audit actor.
import { after } from "next/server";
import { auth } from "@/auth";
import { changed, changedOutside } from "@/lib/cached";
import { can, fullAccess } from "@/lib/access/roles";
import { partsOf } from "@/lib/access/columns";
import { isPart, isPartField, savePartField, setLinePart } from "@/lib/tender/part";
import { db } from "@/lib/db";
import { batchUpdateAllocatedTo, isEditField, updateAllocatedTo, updateField, type EditResult } from "@/lib/tender/enquiry-edit";
import { mayOpenDocket, NOT_YOURS } from "@/lib/tender/own";
import { prismaDb } from "@/lib/tender/sql";
import { refreshPartyContacts } from "@/lib/tender/party-contacts";
import { refreshSummary, syncSmartsheet } from "@/lib/tender/sync/smartsheet";

/** Signed in with an enquiry or tender business role, or admin (who holds every permission). */
async function editor(): Promise<string | null> {
  const user = (await auth())?.user;
  if (!user || !(can(user, "edit.enquiry") || can(user, "edit.tender"))) return null;
  return user.email ?? user.id;
}
/** The row edits of the enquiry list: also the "user" role (Puja, 15-Dec-26); viewer stays read only. */
async function rowEditor(): Promise<string | null> {
  const user = (await auth())?.user;
  if (!user || !(can(user, "edit.enquiryRows") || can(user, "edit.enquiry") || can(user, "edit.tender"))) return null;
  return user.email ?? user.id;
}
const DENIED: EditResult = { success: false, error: "You can view this, but not change it: it needs an enquiry or tender role (ask the admin)." };
const fail = (err: unknown): EditResult => ({ success: false, error: err instanceof Error ? err.message : "Unexpected error" });

/**
 * One inline edit of a docket. Allocated To: permanent once set, then every other unallocated docket of the same party
 * goes to the same person (laser-tender app/page.tsx:334-358 calls batchUpdateAllocatedTo right after).
 */
export async function editEnquiry(docketNumber: string, field: string, value: string | null, part?: string | null): Promise<EditResult> {
  const actor = await rowEditor();
  if (!actor) return DENIED;
  if (!(await mayOpenDocket(prismaDb(db), (await auth())?.user, docketNumber))) return { success: false, error: NOT_YOURS };
  // a part's own Status or Allocated To on a docket of cables and conductors (lib/tender/part.ts): only a part given to the person on /dev/access (user, 24-Dec-26)
  if (part != null) {
    if (typeof docketNumber !== "string" || !isPart(part) || !isPartField(field) || !partsOf((await auth())?.user).includes(part)) return { success: false, error: "Invalid request" };
    try {
      const r = await savePartField(prismaDb(db), actor, docketNumber, part, field, value);
      if (r.success) changed();
      return r;
    } catch (err) {
      return fail(err);
    }
  }
  if (field === "tenderPurchase") return editEnquiryType(actor, docketNumber, value);
  if (typeof docketNumber !== "string" || !docketNumber.trim() || !isEditField(field)) return { success: false, error: "Invalid request" };
  try {
    if (field === "allocatedTo") {
      const r = await updateAllocatedTo(db, actor, docketNumber, value);
      if (!r.success) return r;
      const batch = await batchUpdateAllocatedTo(db, actor, docketNumber, value);
      // app/page.tsx:350-352: a failed same-party fill does not undo the allocation.
      if (!batch.success) console.error("Same-party auto-fill failed:", batch.error);
      changed();
      return { success: true, updatedCount: batch.updatedCount, updatedDocketNumbers: batch.updatedDocketNumbers };
    }
    const r = await updateField(db, actor, docketNumber, field, value);
    // a number or an email typed here is the party's: on all its enquiries at once
    // after the response: the refresh takes about 3 s, the save must not wait for it
    if (r.success && (field === "contactNo" || field === "emailId")) after(() => refreshPartyContacts(prismaDb(db)).then(changedOutside, (e) => console.error("[PartyContacts]", e)));
    if (r.success) changed();
    return r;
  } catch (err) {
    return fail(err);
  }
}

/** A person puts an item line under Cable or Conductor (or back to "not decided"); the job that reads the lines leaves it alone after that. */
export async function setItemPart(itemId: string, part: string | null): Promise<EditResult> {
  const user = (await auth())?.user;
  if (!user || !fullAccess(user.role)) return DENIED;
  if (typeof itemId !== "string" || !(part === null || isPart(part))) return { success: false, error: "Invalid request" };
  try {
    const r = await setLinePart(prismaDb(db), user.email ?? user.id, itemId, part);
    if (r.success) changed();
    return r;
  } catch (err) {
    return fail(err);
  }
}

/** Enquiry type from the list's dropdown (Puja, 15-Dec-26). Saved on the docket; a Smartsheet docket is changed in Smartsheet
 *  (the next import would overwrite it here). Priority of the types: Laser Tender 1, Purchase 2, Tender 3, Budgetary 4. */
const ENQUIRY_TYPES = ["Laser Tender", "Purchase", "Tender", "Budgetary"] as const;
async function editEnquiryType(actor: string, docketNumber: string, value: string | null): Promise<EditResult> {
  if (typeof docketNumber !== "string" || !docketNumber.trim()) return { success: false, error: "Invalid request" };
  if (value !== null && value !== "" && !(ENQUIRY_TYPES as readonly string[]).includes(value)) return { success: false, error: `Allowed: ${ENQUIRY_TYPES.join(", ")}` };
  try {
    const sql = prismaDb(db);
    const before = (await sql.query(`SELECT master, enquiry_category, field_source->'enquiry_category'->>'source' AS type_source FROM enquiry WHERE docket_no = $1 AND deleted_at IS NULL`, [docketNumber])).rows[0];
    if (!before) return { success: false, error: "Record not found" };
    // A Smartsheet docket: only a blank type, or one the app filled or a person picked here, may be changed (kept by the import until Smartsheet gives one).
    if (before.master !== "dashboard" && !["auto", "manual"].includes(before.type_source) && String(before.enquiry_category ?? "").trim()) return { success: false, error: "This docket's type comes from Smartsheet: change it there." };
    await sql.query(`UPDATE enquiry SET enquiry_category = $2, updated_at = now(), updated_by = $3,
      field_source = field_source || '{"enquiry_category": {"source": "manual", "confidence": "high"}}'::jsonb WHERE docket_no = $1`, [docketNumber, value || null, actor]);
    await sql.query(`INSERT INTO audit_log (actor, action, table_name, pk, changes) VALUES ($1, 'UPDATE', 'enquiry', $2, $3::jsonb)`,
      [actor, docketNumber, JSON.stringify({ enquiry_category: { old: before.enquiry_category ?? null, new: value || null } })]);
    changed();
    return { success: true };
  } catch (err) {
    return fail(err);
  }
}

/**
 * laser-tender actions/tenders.ts:81-95 syncSmartsheetData ("Refresh Data"): Smartsheet → our tables, now. The Smartsheet step of
 * the daily job (lib/tender/sync/daily.ts), which needs no office network – as there, the enquiry and item sheets by modified date
 * only (the daily job re-reads every row); no allocation, no recost, nothing written to Smartsheet.
 * Runs inside the page's maxDuration (app/enquiry/[slug]/page.tsx); a run already under way is joined, not started twice.
 */
export async function refreshEnquiriesAction(): Promise<{ success: boolean; text: string }> {
  if (!(await editor())) return { success: false, text: DENIED.error! };
  try {
    const r = refreshSummary(await syncSmartsheet(prismaDb(db, 300_000))); // a whole sheet is one transaction (daily.ts TX_MS), capped by maxDuration
    // the Circulars price list too, for the list's "Price list" column (Puja, 26-Dec-26); a failed read keeps the last copy
    const { syncPriceList } = await import("@/lib/tender/sync/gsheets");
    const pl = await syncPriceList(prismaDb(db, 120_000)).catch(() => ({ failed: ["price list"] }));
    if (r.success) changed();
    return { ...r, text: `${r.text} ${pl.failed.length ? "Price list not read (last copy kept)." : "Price list updated."}` };
  } catch (err) {
    console.error("[SmartsheetRefresh] Error:", err);
    return { success: false, text: err instanceof Error ? err.message : "Failed to refresh from Smartsheet." };
  }
}

/**
 * "Cost pending" (Puja, 15-Dec-26): every pending Purchase and Laser Tender docket of the last month costed as on today, those already
 * costed included (a new revision at today's rates unless costed today). As much as fits in the page's time; a second click carries on.
 */
export async function costPendingAction(): Promise<{ success: boolean; text: string }> {
  const actor = await editor();
  if (!actor) return { success: false, text: DENIED.error! };
  try {
    const { processPending, SPEC_COSTING_FROM } = await import("@/lib/tender/pending");
    const { todayIst } = await import("@/lib/tender/logistics-data");
    // Every pending docket, any type (Puja, 15-Dec-26: costing not generated): first those never costed, in the priority order
    // (Laser Tender, Purchase, Tender, Budgetary, blank; newest first); then, if time is left, re-cost the last month's at today's rates.
    const sql = prismaDb(db, 280_000), today = todayIst(), t0 = Date.now();
    // Pending dockets first, then the quoted ones (Puja, 16-Dec-26: cost every docket, even one already quoted, to compare); a run
    // made before consumption came from the spec (SPEC_COSTING_FROM) is made again.
    const r = await processPending(sql, { today, budgetMs: 200_000, actor, redoBefore: SPEC_COSTING_FROM });
    let recosted = 0, quoted = 0, more = r.stoppedAtBudget;
    if (!more) {
      const rq = await processPending(sql, { today, budgetMs: Math.max(0, 200_000 - (Date.now() - t0)), actor, quoted: true, redoBefore: SPEC_COSTING_FROM });
      quoted = rq.costed; r.failed.push(...rq.failed); more = rq.stoppedAtBudget;
    }
    if (!more) {
      const r2 = await processPending(sql, { today, budgetMs: Math.max(0, 200_000 - (Date.now() - t0)), actor, sinceDays: 30, recost: true });
      recosted = r2.costed;
      more = r2.stoppedAtBudget;
    }
    changed();
    const why = r.failed.length ? `; not costed: ${[...new Set(r.failed.map((f) => f.reason))].slice(0, 3).join(" / ")}` : "";
    return { success: true, text: `${r.costed} pending and ${quoted} quoted dockets costed, ${recosted} re-costed at today's rates, ${r.failed.length} not costed${why}${more ? "; more left - click again" : "; all done"}` };
  } catch (err) {
    console.error("[CostPending] Error:", err);
    return { success: false, text: err instanceof Error ? err.message : "Could not cost the pending dockets." };
  }
}

/** "Compare costings": the AI costing against the costing team's sheet ("Cost" upload) for every docket of the last month. */
export async function compareCostingsAction(): Promise<{ success: boolean; text: string }> {
  const actor = await editor();
  if (!actor) return { success: false, text: DENIED.error! };
  try {
    const { compareCostings } = await import("@/lib/tender/costing-compare");
    const { todayIst } = await import("@/lib/tender/logistics-data");
    const r = await compareCostings(prismaDb(db, 280_000), { today: todayIst(), days: 30, limit: 150 });
    changed();
    const err = r.errors[0] ? `; first error (${r.errors[0].docket}): ${r.errors[0].error}` : "";
    return { success: r.errors.length === 0 || r.compared > 0, text: `${r.compared} compared, ${r.errors.length} could not be read${err}` };
  } catch (err) {
    console.error("[CompareCostings] Error:", err);
    return { success: false, text: err instanceof Error ? err.message : "Could not compare the costings." };
  }
}
