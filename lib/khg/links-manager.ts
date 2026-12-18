// Capital goods purchase – the Purchase manager's writes (pure write-sets for lib/khg/write.ts). MD only: the MD's answer
// to the manager, a prompt run or cancelled, a new requirement, a card closed or reopened. Each is a cell or a row in a
// CAPGOODS tab the manager reads at its next run; nothing is sent from here (docs/khg-apps-rules.md section 2).
import { MGR_TABS, MH, RESULT_RUN, WAITING, nrKey, resultStep, type Decision, type Run } from "./apps/purchase-manager.ts";
import { STALE, istStamp, type WriteOp } from "./write.ts";

/** A Manager Runs row is found by its time, run name and step together (the tab has no id column). */
const runTarget = (k: { at: string; run: string; step: string }) =>
  ({ sheet: "CAPGOODS", tab: MGR_TABS.runs, key: { header: MH.runs.at, value: k.at }, and: { [MH.runs.run]: k.run, [MH.runs.step]: k.step } }) as const;

export type RunKey = { at: string; run: string; step: string };

/** The MD's word on a manager row: Yes, No, or his answer alone (the source's wording, so the manager reads it). */
export function mdAnswer(o: { key: RunKey; kind: "yes" | "no" | "save"; text: string; shown: string; now: Date }): WriteOp[] | string {
  const txt = o.text.trim();
  if (o.kind === "save" && !txt) return "Type your answer first, then tap Save.";
  const head = o.kind === "yes" ? "MD: YES – go ahead" : o.kind === "no" ? "MD: NO – do not do it" : "MD answer";
  const v = head + (txt ? (o.kind === "save" ? ": " : " – note: ") + txt : "") + " · " + istStamp(o.now) + " (app)";
  return [{ kind: "set", ...runTarget(o.key), set: { [MH.runs.md]: v }, expect: { [MH.runs.md]: o.shown } }];
}

/** "Run done – <AI>" on a prompt: the manager then checks the sheet for the new rows. */
export function promptRan(o: { key: RunKey; ai: string; shown: string; now: Date }): WriteOp[] {
  const v = `MD ran it in ${o.ai} · ${istStamp(o.now)} (app) – manager to check the sheet for new rows`;
  return [{ kind: "set", ...runTarget(o.key), set: { [MH.runs.md]: v }, expect: { [MH.runs.md]: o.shown } }];
}

/**
 * Cancel a prompt (this row), or undo the cancel (every row of the same title that says "MD not running"), from a fresh
 * read of the tab.
 */
export function promptCancel(o: { key: RunKey; undo: boolean; runs: readonly Run[]; now: Date }): WriteOp[] | string {
  const me = o.runs.filter((r) => r.at === o.key.at && r.run === o.key.run && r.step === o.key.step);
  if (me.length !== 1) return me.length ? "This prompt is in the sheet more than once – reload." : STALE;
  if (!o.undo) {
    if (/^MD not running/i.test(me[0].md)) return [];
    const v = `MD not running this · cancelled ${istStamp(o.now)} (app) – manager: do not offer this prompt again`;
    return [{ kind: "set", ...runTarget(o.key), set: { [MH.runs.md]: v }, expect: { [MH.runs.md]: me[0].md } }];
  }
  const title = o.key.step.trim();
  return o.runs
    .filter((r) => r.step.trim() === title && /^MD not running/i.test(r.md))
    .map((r) => ({ kind: "set", ...runTarget(r), set: { [MH.runs.md]: "" }, expect: { [MH.runs.md]: r.md } }) as WriteOp);
}

/** A new requirement from the MD: one row (Item is its key, so the same item twice is refused). */
export function newRequirement(o: { item: string; spec: string; qty: string; site: string; by: string; have: readonly string[]; now: Date }): WriteOp[] | string {
  const item = o.item.trim();
  if (!item || !o.site.trim()) return "Please fill Item and Delivery site.";
  if (o.have.some((x) => x.trim().toLowerCase() === item.toLowerCase())) return "This item is already saved.";
  const h = MH.nr;
  return [
    {
      kind: "append",
      sheet: "CAPGOODS",
      tab: MGR_TABS.nr,
      key: { header: h.item, value: item },
      row: { [h.at]: istStamp(o.now), [h.item]: item, [h.spec]: o.spec.trim(), [h.qty]: o.qty.trim(), [h.site]: o.site.trim(), [h.by]: o.by.trim(), [h.status]: "New – manager to check vendor list", [h.saved]: "MD (app)" },
    },
  ];
}

/** Close a card, or reopen it (its one row in 'App – Closed Cards'). The manager, reminders and call list skip a closed card. */
export function cardStatus(o: { card: string; close: boolean; shown: string; have: boolean; user: string; now: Date }): WriteOp[] | string {
  const card = o.card.trim();
  if (!card) return "No card named.";
  const h = MH.closed,
    st = o.close ? "Closed" : "Open";
  const target = { sheet: "CAPGOODS", tab: MGR_TABS.closed, key: { header: h.card, value: card } } as const;
  if (!o.have) return o.shown ? STALE : [{ kind: "append", ...target, row: { [h.card]: card, [h.status]: st, [h.at]: istStamp(o.now), [h.by]: "MD (app)" } }];
  if (o.shown === st) return [];
  return [{ kind: "set", ...target, set: { [h.status]: st, [h.at]: istStamp(o.now), [h.by]: "MD (app)" }, expect: { [h.status]: o.shown } }];
}

/**
 * The MD's Use / Don't use on a vendor the auto search found: its one row in 'App – Search Vendor Decisions', keyed by
 * company + the search's result step. The manager merges the "Use" vendors into the vendor sheet at its next run.
 */
export function vendorDecision(o: { company: string; search: string; decision: Decision; shown: string; have: boolean; now: Date }): WriteOp[] | string {
  const company = o.company.trim(), search = o.search.trim();
  if (!company || !search) return "No vendor named.";
  const h = MH.pick;
  const target = { sheet: "CAPGOODS", tab: MGR_TABS.pick, key: { header: h.company, value: company }, and: { [h.search]: search } } as const;
  const was = o.shown === WAITING ? "" : o.shown;
  if (!o.have) return was ? STALE : [{ kind: "append", ...target, row: { [h.company]: company, [h.search]: search, [h.decision]: o.decision, [h.at]: istStamp(o.now), [h.by]: "MD (app)" } }];
  if (was === o.decision) return [];
  return [{ kind: "set", ...target, set: { [h.decision]: o.decision, [h.at]: istStamp(o.now), [h.by]: "MD (app)" }, expect: { [h.decision]: was } }];
}

export { RESULT_RUN, nrKey };

/** A sheet cell holds at most 50,000 characters. */
// 30,000: the write-set also goes into the journal (one cell, at most 49,000 characters with the JSON around it).
const CELL = 30_000;

/**
 * A prompt run on the website: its answer as a new 'App – Manager Runs' row (for the manager to merge into the vendor
 * sheet), and – for a manager prompt – that prompt row marked as run, so it moves to Done.
 */
export function resultRow(o: { title: string; text: string; model: string; searches: number; prompt: { key: RunKey; shown: string } | null; tabs?: readonly string[]; now: Date }): WriteOp[] {
  const t = istStamp(o.now), h = MH.runs, step = resultStep(o.title);
  const text = (o.tabs?.length ? `Vendor tabs: ${o.tabs.join(", ")}\n\n` : "") + (o.text.length > CELL ? o.text.slice(0, CELL) + "\n… (cut: the full answer was longer than one sheet cell)" : o.text);
  const ops: WriteOp[] = [
    {
      kind: "append",
      sheet: "CAPGOODS",
      tab: MGR_TABS.runs,
      key: { header: h.at, value: t },
      and: { [h.run]: RESULT_RUN, [h.step]: step },
      row: { [h.at]: t, [h.run]: RESULT_RUN, [h.step]: step, [h.checked]: `Auto search on the website (${o.model}, ${o.searches} web searches)`, [h.result]: "Answer below – manager to check the sources and merge new vendors into the vendor sheet", [h.action]: text, [h.needs]: "No", [h.md]: "Website auto search – manager to merge" },
    },
  ];
  if (o.prompt)
    ops.push({ kind: "set", ...runTarget(o.prompt.key), set: { [h.md]: `MD ran it in the website (auto search, MD's standing order 17-Dec) · ${t} – manager to check the result row` }, expect: { [h.md]: o.prompt.shown } });
  return ops;
}
