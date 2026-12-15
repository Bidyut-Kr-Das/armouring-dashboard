"use server";

// Capital goods purchase – the server actions of the PENDING screen and the MD CHECKLIST (docs/khg-apps-rules.md
// sections 1, 4 and 5). Every action goes through khgWrite (lib/khg/guard.ts): the signed-in user is checked on the
// server (MD-only by e-mail where the rules say so), the sheet is read fresh, and the planner of lib/khg/links-pending.ts
// gives one write-set – the button's own cells plus its link-rule follow-ups, all or none. Nothing here sends a mail or a
// WhatsApp, calls n8n or AI: Approve only writes the decision cell.
import { z } from "zod";
import { APP_TABS, H, build, col, pendingOf } from "@/lib/khg/apps/capital-goods";
import { khgWrite } from "@/lib/khg/guard";
import { records, tabOf } from "@/lib/khg/live";
import { clearLive, liveTabs } from "@/lib/khg/live-read";
import { choiceOps, decisionOps, dropOps, noteOps, statusNeedsMd, statusOps, tickOps, type Fresh } from "@/lib/khg/links-pending";
import { isMd } from "@/lib/khg/md";
import { istStamp, type WriteResult } from "@/lib/khg/write";

const BAD: WriteResult = { ok: false, reason: "refused", message: "Not saved: the request was not understood – reload." };
const actionId = z.string().uuid();
const pId = z.string().trim().min(1).max(20);
const cell = z.string().max(50000);

/** The Pending, Checklist and RFQ vendor rows, read now (never from the 30 s cache); a string = why it could not be read. */
async function fresh(): Promise<Fresh | string> {
  clearLive();
  const r = await liveTabs("CAPGOODS", [APP_TABS.log, APP_TABS.ov, APP_TABS.pi, APP_TABS.qf, APP_TABS.mc]);
  if (!r.ok) return r.message;
  const rec = (tab: string) => records(tabOf(r, tab));
  const pending = rec(APP_TABS.pi), ov = rec(APP_TABS.ov);
  const vendors = build(rec(APP_TABS.log), ov, pending.map(pendingOf).filter((p) => p.id), rec(APP_TABS.qf)).map((v) => ({ key: v.key, rfq: v.rfq, name: v.name, st: v.st }));
  return { pending, checklist: rec(APP_TABS.mc), vendors, ovThreads: ov.map((x) => col(x, H.ov.thread)).filter(Boolean), stamp: istStamp(new Date()) };
}
const withFresh = async <T,>(plan: (f: Fresh) => T): Promise<T | string> => {
  const f = await fresh();
  return typeof f === "string" ? f : plan(f);
};

const Decide = z.object({ actionId, id: pId, decision: z.enum(["approve", "redraft", "suggest", "hold", "stop"]), suggestion: z.string().max(5000).optional(), shown: z.object({ status: cell, decision: cell }) });
/**
 * MD only. ✅ Approve / ✏️ Redraft / 💡 Give my suggestion / ⏸️ Hold / 🚫 No further reminder (on a "Vendor asked us"
 * row: 🗑️ Drop this query). Writes the decision cell (L3); Approve is not send.
 */
export async function decidePending(input: z.input<typeof Decide>): Promise<WriteResult> {
  const p = Decide.safeParse(input);
  if (!p.success) return BAD;
  return khgWrite({ actionId: p.data.actionId, mdOnly: true, ops: () => withFresh((f) => decisionOps(p.data, f)) });
}

const Drop = z.object({ actionId, pendingId: pId.optional(), threadId: z.string().trim().regex(/^[0-9a-f]{12,}$/).optional(), shownStatus: cell.optional() }).refine((x) => !!x.pendingId || !!x.threadId);
export type DropQueryInput = z.input<typeof Drop>;
const drop = (input: DropQueryInput, undo: boolean) => {
  const p = Drop.safeParse(input);
  if (!p.success) return Promise.resolve(BAD);
  return khgWrite({ actionId: p.data.actionId, mdOnly: true, ops: () => withFresh((f) => dropOps({ ...p.data, undo }, f)) });
};
/** MD only. 🗑️ Drop this query: by the pending P## (Pending card) or by the vendor's Gmail thread id (Home screen). */
export async function dropPendingQuery(input: DropQueryInput): Promise<WriteResult> {
  return drop(input, false);
}
/** MD only. ↩️ Undo drop: the pending row back to Open, the vendor back to "Query – our reply due". */
export async function undoDropPendingQuery(input: DropQueryInput): Promise<WriteResult> {
  return drop(input, true);
}

const Choice = z.object({ actionId, id: pId, choice: z.string().max(40), shown: cell });
/** MD only. The send-choice buttons: Reminder send choice (MD). Nothing is sent. */
export async function setPendingChoice(input: z.input<typeof Choice>): Promise<WriteResult> {
  const p = Choice.safeParse(input);
  if (!p.success) return BAD;
  return khgWrite({ actionId: p.data.actionId, mdOnly: true, ops: () => choiceOps(p.data) });
}

const Status = z.object({ actionId, id: pId, status: z.string().max(40), shown: cell });
/** The status buttons (writer; to or from Dropped: MD only). Done / Dropped also update the MD Checklist rows (L2). */
export async function setPendingStatus(input: z.input<typeof Status>): Promise<WriteResult> {
  const p = Status.safeParse(input);
  if (!p.success) return BAD;
  // `shown` is checked against the sheet by the write (stale check), so it cannot be used to get past the MD check.
  return khgWrite({ actionId: p.data.actionId, mdOnly: statusNeedsMd(p.data.shown, p.data.status), ops: (email) => withFresh((f) => statusOps(p.data, f, isMd({ email }))) });
}

const Note = z.object({ actionId, id: pId, note: cell, shown: cell });
/** Decision / note of a pending item (writer). */
export async function savePendingNote(input: z.input<typeof Note>): Promise<WriteResult> {
  const p = Note.safeParse(input);
  if (!p.success) return BAD;
  return khgWrite({ actionId: p.data.actionId, ops: () => noteOps(p.data) });
}

const Tick = z.object({ actionId, id: pId, ticked: z.boolean(), shown: cell });
/** MD only. A tick box of the MD Checklist (row by its G## / R##). */
export async function tickChecklist(input: z.input<typeof Tick>): Promise<WriteResult> {
  const p = Tick.safeParse(input);
  if (!p.success) return BAD;
  return khgWrite({ actionId: p.data.actionId, mdOnly: true, ops: () => tickOps(p.data, istStamp(new Date())) });
}
