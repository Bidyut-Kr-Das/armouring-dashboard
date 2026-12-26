"use server";

import { auth } from "@/auth";
import { changed } from "@/lib/cached";
import { db } from "@/lib/db";
import { mayOpenDocket, NOT_YOURS } from "@/lib/tender/own";
import { can, NO_PERMISSION } from "@/lib/access/roles";
import { logUsage } from "@/lib/access/usage-log";
import { prismaDb } from "@/lib/tender/costing/prisma-db";
import { draftCosting, saveTypedInputs, type TypedInputs } from "@/lib/tender/costing/run";
import { readBands, saveBands } from "@/lib/tender/costing/profit-band";
import { readRules, sendMail } from "@/lib/tender/price-move";
import { keepRevision, revisedOffer, sendOffer } from "@/lib/tender/target-offer";

// laser-tender actions/costing.ts: the draft run, the typed costing inputs and the profit limits – the admin only there, here
// can(user, "edit.settings") (the admin role). Actor = the signed-in user's email.
type Result = { success: boolean; error?: string };
const message = (err: unknown) => (err instanceof Error ? err.message : "An unexpected server error occurred.");
/** IST calendar day, YYYY-MM-DD (laser-tender used the server's local day, which was IST). */
const istToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

async function admin(docket: string) {
  const user = (await auth())?.user;
  if (!user?.email) throw new Error("Sign in first.");
  if (!can(user, "edit.settings")) throw new Error(NO_PERMISSION("edit.settings"));
  if (!(await mayOpenDocket(prismaDb(db), user, docket.trim()))) throw new Error(NOT_YOURS);
  return { ...user, email: user.email };
}

// laser-tender actions/costing.ts:10
export async function runDraftCosting(docketNo: string): Promise<Result & { revision?: number; runId?: string }> {
  try {
    const user = await admin(docketNo);
    const res = await draftCosting(prismaDb(db), docketNo.trim(), user.email, istToday());
    changed();
    return { success: true, revision: res.revision, runId: String(res.runId) };
  } catch (err) {
    console.error("[DraftCosting] Error:", err);
    return { success: false, error: message(err) };
  }
}

/** The same offer with only the RM rates revised to today's, kept as the newest revision (Puja, 16-Dec-26). */
export async function makeRevisedOffer(docketNo: string): Promise<{ success: boolean; text: string }> {
  try {
    await admin(docketNo);
    const d = prismaDb(db), o = await revisedOffer(d, docketNo.trim(), istToday());
    if (!o) throw new Error("No costing sheet of the costing team is uploaded for this docket (Cost form)");
    const r = await keepRevision(d, docketNo.trim(), o);
    changed();
    return { success: true, text: `${r.made ? "Made" : "No change from"} revision ${r.revision}${o.notes.length ? `. ${o.notes.join("; ")}` : ""}` };
  } catch (err) {
    console.error("[RevisedOffer] make:", err);
    return { success: false, text: message(err) };
  }
}

/** Admin's approval: the mail shown on the page goes to the party. */
export async function approveRevisedOffer(docketNo: string, revision: number): Promise<{ success: boolean; text: string }> {
  try {
    const user = await admin(docketNo);
    const to = await sendOffer(prismaDb(db), docketNo.trim(), revision, user.email, istToday(), sendMail, (await readRules(db)).cc);
    changed();
    return { success: true, text: `Sent to ${to}` };
  } catch (err) {
    console.error("[RevisedOffer] send:", err);
    return { success: false, text: message(err) };
  }
}

// laser-tender actions/costing.ts:63
export async function saveCostingInputs(docketNo: string, itemId: string, v: Omit<TypedInputs, "updated_by">): Promise<Result> {
  try {
    const user = await admin(docketNo);
    if (!/^\d+$/.test(itemId)) throw new Error("Unknown item");
    await saveTypedInputs(prismaDb(db), itemId, v, user.email);
    await logUsage(user, { kind: "edit", screen: `/quotation/costing/${docketNo}`, what: `costing_item_input:${itemId}`, field: "inputs", old: null, new: v });
    changed();
    return { success: true };
  } catch (err) {
    console.error("[CostingInputs] Error:", err);
    return { success: false, error: message(err) };
  }
}

// laser-tender actions/costing.ts:81 – writes flow_rules.va, the limits Business Flow reads too
export async function saveProfitBands(docketNo: string, greenPct: number, amberPct: number): Promise<Result> {
  try {
    const user = await admin(docketNo);
    const d = prismaDb(db);
    const old = await readBands(d);
    await saveBands(d, greenPct, amberPct, user.email);
    await logUsage(user, { kind: "edit", screen: `/quotation/costing/${docketNo}`, what: "setting:flow_rules", field: "va", old: { okPct: old.green * 100, reviewPct: old.amber * 100 }, new: { okPct: greenPct, reviewPct: amberPct } });
    changed();
    return { success: true };
  } catch (err) {
    return { success: false, error: message(err) };
  }
}
