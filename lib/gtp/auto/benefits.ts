// Benefit points of a contract-stage GTP (Puja, 18-Dec-26). The contract GTP is made by the same rules as the enquiry GTP; on top, where a
// clause of the tender or order lets us offer something easier for us, the change is proposed. Each proposal is shown in the GTP (Link 1)
// and listed with its clause and benefit (Link 2), where Puja accepts or rejects it; only accepted changes stay in the GTP.
// What counts as a benefit (Puja, 18-Dec-26): a min / max allowance, an alternative material allowed, drum length or its tolerance,
// a lower value the IS allows where the tender permits "as per IS", an "optional" / "if required" test or feature.
// The AI only points at clauses. Code keeps a proposal only when its quote is on the cited page and its new value is in the quote, or is
// the quote's own number with the quote's own ± tolerance applied; anything else is dropped, never guessed.
import { createHash } from "crypto";
import { z } from "zod";
import { ask, type Meter } from "./tender.ts";
import type { GtpItem } from "./draft.ts";

export const BENEFIT_KINDS = ["Minimum or maximum allowed", "Alternative material allowed", "Drum length or tolerance", "Lower value the IS allows", "Optional or if required"] as const;
export type BenefitKind = (typeof BENEFIT_KINDS)[number];
/** The value that stands for leaving out an optional test or feature. */
export const NOT_OFFERED = "Not offered";

export interface Proposal {
  /** Stable over runs (item, row, new value), so a decision outlives "Generate again". */
  id: string;
  erpCode: string;
  item: string;
  sl: string;
  param: string;
  particulars: string;
  unit: string;
  from: string;
  to: string;
  kind: BenefitKind;
  clause: string;
  file: string;
  page: number;
  quote: string;
  benefit: string;
}

const norm = (s: string) => s.toLowerCase().replace(/[‐-―−]/g, "-").replace(/\s+/g, " ").trim();
const numbers = (s: string) => [...s.replace(/,/g, "").matchAll(/\d+(?:\.\d+)?/g)].map((m) => parseFloat(m[0]));
export const proposalId = (erpCode: string, param: string, to: string) => createHash("sha1").update(`${erpCode.trim().toUpperCase()}|${param}|${norm(to)}`).digest("hex").slice(0, 12);

/** The proposal's new value comes from its quote: written in it, or the quote's number with the quote's ± tolerance. */
export function valueFromQuote(to: string, quote: string, kind: BenefitKind): boolean {
  const t = norm(to), q = norm(quote);
  if (!t) return false;
  if (kind === "Optional or if required") return t === norm(NOT_OFFERED) && /optional|if required|if specified|if asked|on request|when called for/.test(q);
  if (q.includes(t)) return true;
  const want = numbers(t);
  if (want.length !== 1) return false;
  const pct = [...q.matchAll(/(?:±|\+\/-|\+-|plus or minus|plus\/minus)\s*(\d+(?:\.\d+)?)\s*%/g)].map((m) => parseFloat(m[1]));
  if (!pct.length) return false;
  return numbers(q).some((base) => pct.some((p) => [base * (1 - p / 100), base * (1 + p / 100)].some((x) => Math.abs(x - want[0]) < 1e-6 * Math.max(1, x))));
}

/** Kept: the quote is on its page, the value comes from the quote, the row exists and really changes. */
export function checkProposal(p: Omit<Proposal, "id" | "item" | "particulars" | "unit" | "from">, pages: Record<string, string[]>, items: GtpItem[]): Proposal | null {
  const page = pages[p.file]?.[p.page - 1];
  if (!page || !p.quote.trim() || !norm(page).includes(norm(p.quote))) return null;
  if (!BENEFIT_KINDS.includes(p.kind) || !valueFromQuote(p.to, p.quote, p.kind)) return null;
  const item = items.find((i) => i.erpCode.trim().toUpperCase() === p.erpCode.trim().toUpperCase());
  const row = item?.values.find((v) => v.param === p.param && (!p.sl || v.sl === p.sl)) ?? item?.values.find((v) => v.param === p.param);
  if (!item || !row || norm(row.value) === norm(p.to)) return null;
  return { ...p, id: proposalId(item.erpCode, row.param, p.to), item: item.title, erpCode: item.erpCode, sl: row.sl, particulars: row.particulars, unit: row.unit, from: row.value };
}

// The pages worth reading for latitude: those the draft cites, and those that use the words a latitude is written in. About 60k tokens at most.
const LATITUDE = /optional|if required|if specified|or equivalent|alternativ|minimum|maximum|not less than|not more than|tolerance|±|\+\/-|shall be at least|as per is|drum length/i;
const PAGE_CHARS = 240_000;
export function benefitPages(pages: Record<string, string[]>, items: GtpItem[]): string {
  const cited = new Set(items.flatMap((i) => i.values.flatMap((v) => [v.tenderRef, v.sourceRef].filter(Boolean) as string[])));
  const out: string[] = [];
  let size = 0;
  for (const [file, list] of Object.entries(pages)) {
    list.forEach((text, i) => {
      const n = i + 1, wanted = [...cited].some((r) => r.includes(file) && new RegExp(`p\\.?\\s*${n}\\b`).test(r)) || LATITUDE.test(text);
      if (!wanted || size + text.length > PAGE_CHARS) return;
      size += text.length;
      out.push(`<page file="${file}" n="${n}">\n${text}\n</page>`);
    });
  }
  return out.join("\n");
}

const answer = z.object({
  proposals: z.array(z.object({
    erp_code: z.string().describe("ERP code of the GTP item the change is for"),
    param: z.string().describe("The row's parameter key, exactly as listed"),
    sl: z.string().describe("The row's Sl. No., exactly as listed"),
    to: z.string().describe(`The value to offer in place of the GTP's value: copied from inside the quote, or the quote's number with the quote's own ± tolerance applied; "${NOT_OFFERED}" for an optional test or feature left out`),
    kind: z.enum(BENEFIT_KINDS),
    file: z.string().describe("The file name, exactly as in the page tag"),
    page: z.number().describe("The page number, as in the page tag"),
    clause: z.string().describe("The clause number or heading on that page, empty when it has none"),
    quote: z.string().describe("A short passage copied character for character from that one page, giving the latitude"),
    benefit: z.string().describe("In one plain sentence, what Laser Power & Infra Limited gains: less material, a cheaper material, less testing, an easier drum"),
  })),
});

/** Proposals for the draft, checked by code. Never throws: a failed read is a note, and the GTP stays without proposals. */
export async function proposeBenefits(draft: { items: GtpItem[]; pages: Record<string, string[]> }, meter: Meter, asker: typeof ask = ask): Promise<{ proposals: Proposal[]; notes: string[] }> {
  const text = benefitPages(draft.pages, draft.items);
  if (!text) return { proposals: [], notes: ["Benefit points: no tender or order page was read, so none could be proposed"] };
  const rows = draft.items.map((i) => `Item ${i.erpCode} (${i.title}):\n${i.values.map((v) => `  ${v.sl} | ${v.param} | ${v.particulars} | ${v.value || "(blank)"}${v.unit ? ` ${v.unit}` : ""}`).join("\n")}`).join("\n\n");
  try {
    const got = await asker(answer,
      `You help Laser Power & Infra Limited, a maker of power cables and overhead conductors, at the contract stage. The GTP below was filled by the tender's requirements. Find where a clause of the tender or order lets us offer a value that is easier or cheaper for us and still complies:
- ${BENEFIT_KINDS[0]}: the clause gives a minimum or maximum, or a range, and the GTP has the nominal or the stricter value.
- ${BENEFIT_KINDS[1]}: the clause allows another material ("or equivalent", "aluminium or copper").
- ${BENEFIT_KINDS[2]}: the clause allows another drum length, or a tolerance on it.
- ${BENEFIT_KINDS[3]}: the clause says "as per IS" and the IS value it points to is lower than the GTP's; give it only when the lower value is written on the page.
- ${BENEFIT_KINDS[4]}: a test or feature the clause calls "optional" or "if required"; offer "${NOT_OFFERED}".
Rules: the quote is copied character for character from ONE page; the new value is inside the quote, or is the quote's number with the quote's own ± tolerance applied. Never a value of your own. If you are not sure, leave it out: a missed benefit is fine, a wrong one is not. Nothing at all is a fine answer.`,
      `GTP rows (Sl | param | particulars | value):\n${rows}\n\nTender and order pages:\n${text}`, meter);
    const proposals: Proposal[] = [];
    let dropped = 0;
    for (const x of got.proposals) {
      const p = checkProposal({ erpCode: x.erp_code, param: x.param, sl: x.sl, to: x.to.trim(), kind: x.kind, file: x.file, page: x.page, clause: x.clause, quote: x.quote, benefit: x.benefit }, draft.pages, draft.items);
      if (p && !proposals.some((q) => q.id === p.id || (q.erpCode === p.erpCode && q.param === p.param))) proposals.push(p); else dropped++;
    }
    return { proposals, notes: dropped ? [`Benefit points: ${dropped} suggestions were dropped (quote not on the page, value not in the quote, or a second change on the same row)`] : [] };
  } catch (e) {
    return { proposals: [], notes: [`Benefit points could not be read this time (${e instanceof Error ? e.message : "failed"}): generate again`] };
  }
}

export type Decision = "accept" | "reject";
export type Decisions = Record<string, { choice: Decision; by: string; at: string }>;

/** The GTP as it goes out: accepted changes in, rejected ones out. `pending`: how an undecided change reads ("proposed" for the
 *  review page, "original" for the copy sent to the client). Each value says whether it was changed and whether it waits. */
export function applyDecisions(items: GtpItem[], proposals: Proposal[], decisions: Decisions, pending: "proposed" | "original") {
  const byRow = new Map(proposals.map((p) => [`${p.erpCode.toUpperCase()}|${p.param}`, p]));
  return items.map((it) => ({
    ...it,
    values: it.values.map((v) => {
      const p = byRow.get(`${it.erpCode.toUpperCase()}|${v.param}`);
      const choice = p ? decisions[p.id]?.choice : undefined;
      const use = p && (choice === "accept" || (!choice && pending === "proposed"));
      return { ...v, value: use ? p.to : v.value, changed: !!use, waiting: !!p && !choice, proposalId: p?.id };
    }),
  }));
}
