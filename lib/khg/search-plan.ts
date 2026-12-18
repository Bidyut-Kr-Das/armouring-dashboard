// Capital goods purchase – the automatic vendor search (MD, 17-Dec-26: "configured in the backend, not shown in the app;
// keywords map it all by themselves; I only get the result in the app"). Pure: what to search, the prompt for it and which
// vendor tabs it belongs to. The job (app/api/jobs/khg-search) runs it; the app shows only the results.
//   - What: every open "Prompt for any AI" the manager wrote (App – Manager Runs) that has no result yet, and every open
//     new requirement (App – New Requirements) whose vendor list is thin (under NR_MIN vendors) – its prompt is built here.
//   - Which tabs: the tabs a prompt names, else the item master (ITEMS) matched by keywords; their companies go with the
//     prompt so the answer skips them.
import { ITEMS } from "./apps/capital-goods.ts";
import { RESULT_RUN, isClosedStatus, nrKey, promptsOf, resultStep, type MgrData, type NewReq } from "./apps/purchase-manager.ts";

/** A new requirement with fewer vendors than this in its list gets a search (the manager's rule: about 10 with e-mail). */
export const NR_MIN = 10;
/** Searches per job call (each takes 1–3 minutes and is a paid AI run). */
export const MAX_PER_RUN = Number(process.env.KHG_SEARCH_MAX_PER_RUN) || 2;

export type SearchItem = { title: string; prompt: string; key: { at: string; run: string; step: string; shown: string } | null; tabs: string[] };

const STOP = new Set(["with", "from", "for", "and", "the", "vendors", "vendor", "makers", "maker", "list", "machines", "machine", "service", "services", "india", "china", "new", "only", "tab", "tabs"]);
const words = (s: string) => String(s || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 3 && !STOP.has(w));

/**
 * The vendor tabs a text belongs to: tabs it names exactly, else item-master rows whose name or tab shares at least two
 * keywords with it (one when the item has only one), best match first.
 */
export function mapTabs(text: string, tabs: readonly string[]): string[] {
  const named = tabs.filter((t) => text.includes(`"${t}"`) || text.includes(`'${t}'`) || text.includes(`tab ${t}`));
  if (named.length) return named;
  const tw = new Set(words(text));
  const scored = new Map<string, number>();
  for (const it of ITEMS) {
    const iw = [...new Set([...words(it.n), ...words(it.t)])];
    const hit = iw.filter((w) => tw.has(w)).length;
    if (hit >= Math.min(2, iw.length) && hit > 0) scored.set(it.t, Math.max(scored.get(it.t) ?? 0, hit));
  }
  return [...scored.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t).slice(0, 3);
}

/** The search prompt for a new requirement (the same rules as the manager's prompts). */
export function nrPrompt(r: NewReq): string {
  return `You are a vendor-search assistant for Laser Power & Infra Ltd, a power cable and conductor manufacturer in West Bengal, India (plants at Dhulagarh, Howrah and Kharagpur).

NEW REQUIREMENT: ${r.item}
${r.spec ? `SPECS: ${r.spec}\n` : ""}${r.qty ? `QUANTITY: ${r.qty}\n` : ""}DELIVERY SITE: ${r.site || "Kharagpur"}${r.by ? `\nNEEDED BY: ${r.by}` : ""}

TASK: Find 10 to 15 real companies that make or supply exactly this item. Makers first; traders only for a standard item and marked "Trader". India first (West Bengal and Eastern India on top), then China and other countries only if the item is a custom or imported machine.

WHERE TO SEARCH: company websites, IndiaMART, TradeIndia, ExportersIndia, JustDial, Made-in-China, Alibaba (overseas only), LinkedIn company pages, trade fair exhibitor lists.

GIVE ONE TABLE, COLUMNS IN THIS ORDER:
Company | City | State / Country | Maker or Trader | What they make (as stated) | Phone | Email | Website | Source | Added by

RULES
- A company counts only if its own page or listing shows this exact item. A directory heading alone is not evidence.
- Never invent a company, person, phone number, e-mail or link. Write "Not found" where a value is not on a real page.
- Phone: +91 XXXXX XXXXX for Indian mobiles, landlines marked (L); skip IndiaMART virtual numbers (080… / 079… that forward calls).
- Copy e-mails exactly as written on the page.
- Source = the exact page URL where you found the company. "Added by" = Claude (website search).
- After the table, one line: "Found: <n> (makers <n>, traders <n>, with email <n>)".`;
}

/** The step a new requirement's search result is saved under. */
export const nrTitle = (item: string) => `Requirement – ${item}`;

/**
 * What the job should search now, oldest need first is not wanted: new requirements first (the MD's newest needs), then
 * the manager's open prompts, newest first. Anything already answered by the website, closed or cancelled is skipped.
 */
export function searchQueue(mgr: MgrData, tabs: readonly string[]): SearchItem[] {
  const done = new Set(mgr.runs.filter((r) => r.run === RESULT_RUN).map((r) => r.step));
  const out: SearchItem[] = [];
  for (const r of [...mgr.nr].reverse()) {
    if (isClosedStatus(mgr.closed[nrKey(r.item)]?.s ?? "") || /search done|enquiry (draft|sent)|po placed|closed/i.test(r.status)) continue;
    if (done.has(resultStep(nrTitle(r.item)))) continue;
    const n = r.tab ? mgr.nrCounts[r.tab] : 0;
    if (n != null && n >= NR_MIN) continue;
    out.push({ title: nrTitle(r.item), prompt: nrPrompt(r), key: null, tabs: r.tab ? [r.tab] : mapTabs(`${r.item} ${r.spec}`, tabs) });
  }
  for (const p of promptsOf(mgr.runs)) {
    if (p.state !== 0 || done.has(resultStep(p.title))) continue;
    out.push({ title: p.title, prompt: p.action, key: { at: p.at, run: p.run, step: p.step, shown: p.md }, tabs: mapTabs(p.action, tabs) });
  }
  return out;
}
