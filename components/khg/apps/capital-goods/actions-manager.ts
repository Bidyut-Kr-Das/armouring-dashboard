"use server";

// Capital goods purchase – the server actions of the Purchase manager page: the MD's word on a manager row, a prompt run
// or cancelled, a new requirement, a card closed or reopened. MD only (lib/khg/guard.ts `khgWrite`), input checked, a
// fresh read where the plan needs one, then the write-set of lib/khg/links-manager.ts – all of it or nothing. Nothing
// here sends a mail or a WhatsApp: the manager acts on these cells at its next run (9:30 AM / 3 PM IST).
import { z } from "zod";
import { MGR_TABS, MH, runOf } from "@/lib/khg/apps/purchase-manager";
import { col } from "@/lib/khg/apps/capital-goods";
import { khgWrite } from "@/lib/khg/guard";
import { AIS } from "@/lib/khg/apps/purchase-manager";
import { cardStatus, mdAnswer, newRequirement, promptCancel, promptRan } from "@/lib/khg/links-manager";
import { records, tabOf } from "@/lib/khg/live";
import { clearLive, liveTabs } from "@/lib/khg/live-read";
import type { WriteResult } from "@/lib/khg/write";

const bad: WriteResult = { ok: false, reason: "refused", message: "Not saved: the form could not be read. Reload the page." };
const text = (max: number) => z.string().max(max);
const actionId = z.string().uuid();
const key = z.object({ at: text(60).min(1), run: text(300), step: text(1000).min(1) });

/** Fresh rows (never the 30 s cache) of one CAPGOODS tab; a refusal text when it cannot be read. */
async function freshTab(tab: string): Promise<Record<string, string>[] | string> {
  clearLive();
  const r = await liveTabs("CAPGOODS", [tab]);
  if (!r.ok) return r.message;
  const t = tabOf(r, tab);
  return t ? records(t) : `The tab '${tab}' was not found in the sheet.`;
}

const answerIn = z.object({ actionId, key, kind: z.enum(["yes", "no", "save"]), text: text(4000), shown: text(4000) });
export type MdAnswerInput = z.infer<typeof answerIn>;
/** Yes / No / My answer on a manager row → its "MD answer / status" cell. */
export async function saveMdAnswer(raw: MdAnswerInput): Promise<WriteResult> {
  const p = answerIn.safeParse(raw);
  if (!p.success) return bad;
  return khgWrite({ actionId: p.data.actionId, mdOnly: true, ops: () => mdAnswer({ key: p.data.key, kind: p.data.kind, text: p.data.text, shown: p.data.shown, now: new Date() }) });
}

const ranIn = z.object({ actionId, key, ai: z.enum(AIS), shown: text(4000) });
export type PromptRanInput = z.infer<typeof ranIn>;
/** "Run done – <AI>" on a prompt for any AI. */
export async function markPromptRan(raw: PromptRanInput): Promise<WriteResult> {
  const p = ranIn.safeParse(raw);
  if (!p.success) return bad;
  return khgWrite({ actionId: p.data.actionId, mdOnly: true, ops: () => promptRan({ key: p.data.key, ai: p.data.ai, shown: p.data.shown, now: new Date() }) });
}

const cancelIn = z.object({ actionId, key, undo: z.boolean() });
export type PromptCancelInput = z.infer<typeof cancelIn>;
/** Cancel a prompt, or undo the cancel. */
export async function setPromptCancel(raw: PromptCancelInput): Promise<WriteResult> {
  const p = cancelIn.safeParse(raw);
  if (!p.success) return bad;
  return khgWrite({
    actionId: p.data.actionId,
    mdOnly: true,
    ops: async () => {
      const rows = await freshTab(MGR_TABS.runs);
      if (typeof rows === "string") return rows;
      return promptCancel({ key: p.data.key, undo: p.data.undo, runs: rows.map(runOf), now: new Date() });
    },
  });
}

const nrIn = z.object({ actionId, item: text(300), spec: text(4000), qty: text(200), site: text(300), by: text(200) });
export type NewRequirementInput = z.infer<typeof nrIn>;
/** New requirement → a row of 'App – New Requirements' (the manager checks the vendor list at its next run). */
export async function saveNewRequirement(raw: NewRequirementInput): Promise<WriteResult> {
  const p = nrIn.safeParse(raw);
  if (!p.success) return bad;
  return khgWrite({
    actionId: p.data.actionId,
    mdOnly: true,
    ops: async () => {
      const rows = await freshTab(MGR_TABS.nr);
      if (typeof rows === "string") return rows;
      return newRequirement({ ...p.data, have: rows.map((r) => col(r, MH.nr.item)), now: new Date() });
    },
  });
}

const cardIn = z.object({ actionId, card: text(400).min(1), close: z.boolean(), shown: text(100) });
export type CardStatusInput = z.infer<typeof cardIn>;
/** Close a card or reopen it → its row of 'App – Closed Cards'. */
export async function setCardStatus(raw: CardStatusInput): Promise<WriteResult> {
  const p = cardIn.safeParse(raw);
  if (!p.success) return bad;
  return khgWrite({
    actionId: p.data.actionId,
    mdOnly: true,
    ops: async (email) => {
      const rows = await freshTab(MGR_TABS.closed);
      if (typeof rows === "string") return rows;
      const hit = rows.filter((r) => col(r, MH.closed.card).trim() === p.data.card.trim());
      if (hit.length > 1) return `${MGR_TABS.closed}: ${p.data.card} is there more than once.`;
      return cardStatus({ card: p.data.card, close: p.data.close, shown: p.data.shown, have: hit.length > 0, user: email, now: new Date() });
    },
  });
}
