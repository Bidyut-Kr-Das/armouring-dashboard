// Capital goods purchase – the Purchase manager (claude.ai "Capital goods purchase" app, version of 17-Dec-26), pure.
// The manager itself runs outside the website (n8n for the fixed checks, Claude for judgment at 9:30 AM and 3 PM IST) and
// writes each run to CAPGOODS 'App – Manager Runs'. This page only shows those rows and records the MD's word on them;
// nothing here sends a mail or a WhatsApp (docs/khg-apps-rules.md section 2).
// Columns are found by header (docs/khg-sheet-map.md); emoji in sheet text are dropped on the page (CLAUDE.md: no emoji).
import { RFQ, cardOf, col, type Rec } from "./capital-goods.ts";

/** CAPGOODS tabs of the Purchase manager; names keep the en dash. */
export const MGR_TABS = {
  runs: "App – Manager Runs",
  ours: "App – Our Replies",
  nr: "App – New Requirements",
  misses: "App – Misses Log",
  closed: "App – Closed Cards",
  exp: "App – Expected Price",
  pick: "App – Search Vendor Decisions",
} as const;

/** Headers of those tabs (as in the sheet). */
export const MH = {
  runs: { at: "Run at (IST)", run: "Run", step: "Step", checked: "What was checked", result: "Result", action: "Action taken", needs: "Needs MD", link: "Link", md: "MD answer / status" },
  ours: { at: "Sent at (IST)", thread: "Thread ID (we replied in)", vendor: "Vendor", answer: "What we answered", due: "Offer due", msg: "Sent message ID", to: "Sent to", by: "Sent by", asked: "Their question", match: "Match vs our confirmed answer", basis: "Based on (confirmed answer) / what differs" },
  nr: { at: "Saved at (IST)", item: "Item", spec: "Specs", qty: "Quantity", site: "Delivery site", by: "Needed by", status: "Status", note: "Manager note (DB check / draft / prompt)", saved: "Saved by", tab: "Vendor tab" },
  misses: { found: "Found (date, by)", card: "Card", what: "What was missed", cause: "Cause", fix: "Fix", check: "Check every run", last: "Last check" },
  closed: { card: "Card (item / RFQ name)", status: "Status (Closed / Open)", at: "Changed at (IST)", by: "By", why: "Reason" },
  exp: { card: "RFQ (card name)", price: "Expected price (manager's estimate, ex-GST)", basis: "Basis / source", upd: "Updated" },
  pick: { company: "Company", search: "Search (result step)", decision: "MD decision (Use / Don't use)", at: "Decided at (IST)", by: "By" },
} as const;

/** Sheet text without emoji, variation selectors or flags, spaces tidied (the website shows no emoji). */
export function plain(s: string | undefined | null): string {
  return String(s ?? "")
    .replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\u{FE0F}\u{20E3}\u{200D}]/gu, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/^\s*[·–-]\s*/, "")
    .trim();
}

// ---- Manager runs ----
/** One row of 'App – Manager Runs'. `key` finds it again for a write: Run at + Run + Step (as in the sheet). */
export type Run = { at: string; run: string; step: string; checked: string; result: string; action: string; needs: string; link: string; md: string };
export const runOf = (r: Rec): Run => {
  const h = MH.runs;
  return { at: col(r, h.at), run: col(r, h.run), step: col(r, h.step), checked: col(r, h.checked), result: col(r, h.result), action: col(r, h.action), needs: col(r, h.needs), link: col(r, h.link), md: col(r, h.md) };
};
/** The MD has answered the row (his answer or status starts "MD"). */
export const answered = (r: Run) => /^MD/i.test(r.md);
/** The row asks the MD (Needs MD = Yes) and he has not answered yet. */
export const needsMd = (r: Run) => /^yes/i.test(r.needs) && !answered(r);
/** A prompt for any AI (the robot rows of the source). */
export const isPrompt = (r: Run) => /^\s*\u{1F916}|prompt for any ai/iu.test(r.step);
const isTrial = (r: Run) => /trial|test/i.test(r.run);
/** Done by n8n (fixed rules) or by Claude (judgment), from the step's own label. */
export const byOf = (r: Run): "n8n" | "Claude" | "" => (/\bn8n\b|\u2699/u.test(r.step) ? "n8n" : /claude|\u{1F9E0}/iu.test(r.step) ? "Claude" : "");

/** "Waiting for your Yes": drafts and questions of real runs (not trials, not n8n's own checks, not prompts). */
export const waitingOf = (runs: readonly Run[]) => runs.filter((r) => needsMd(r) && !isPrompt(r) && !isTrial(r) && !/^\s*\u2699/u.test(r.step)).reverse();
/** "Missed": what the manager found it had not done, not yet fixed. */
export const missedOf = (runs: readonly Run[]) => runs.filter((r) => /\u2757\s*Missed|\bMissed:/u.test(r.step) && !/fixed|acted|closed/i.test(r.md));
/** The runs, newest first: each run = the rows with the same time and run name. */
export function runsOf(runs: readonly Run[]): { at: string; run: string; trial: boolean; rows: Run[] }[] {
  const m = new Map<string, Run[]>();
  for (const r of runs) {
    if (!r.at) continue;
    const k = r.at + "|" + r.run;
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(r);
  }
  return [...m.entries()].reverse().map(([k, rows]) => {
    const [at, run] = k.split("|");
    return { at, run, trial: /trial/i.test(run) || rows.some((r) => /trial/i.test(r.md)), rows };
  });
}

// ---- Prompts run on the website (Claude + web search, /api/khg/ai-search) ----
/** The run name of a prompt run on the website (its result rows in 'App – Manager Runs'). */
export const RESULT_RUN = "Website AI search";
/** The step of a website search result for a prompt title. */
export const resultStep = (title: string) => `Result – ${title}`;
/** The website's answers to a prompt title, newest first. */
export const resultsFor = (runs: readonly Run[], title: string) => runs.filter((r) => r.run === RESULT_RUN && r.step === resultStep(title)).reverse();

// ---- Prompts for any AI ----
export type PState = 0 | 1 | 2; // open, done, cancelled / old
export type Prompt = Run & { state: PState; title: string; verdict: { k: "g" | "o" | "r"; t: string } | null; counts: [string, string] | null; trialIn: string; best: string; next: string };
const verdictOf = (md: string): Prompt["verdict"] => {
  const m = md.match(/verdict:\s*(\u2705|\u{1F7E2}|\u{1F7E0}|\u{1F534}|\u{1F501})\s*([^–·(]*)/u);
  if (!m) return null;
  return { k: m[1] === "\u2705" || m[1] === "\u{1F7E2}" ? "g" : m[1] === "\u{1F534}" ? "r" : "o", t: m[2].trim() };
};
/** Where a prompt works best (from the row, else from what it asks for), as the source says it. */
export function bestIn(r: Run): string {
  const o = r.result.match(/best run in:\s*(.+)/i);
  if (o) return plain(o[1]);
  const t = r.step + " " + r.action.slice(0, 400);
  if (/direct mobile|direct number|phone numbers?|find contacts|wrong phone/i.test(t)) return "Gemini (normal chat) – quick look-ups of one company at a time; fast and free.";
  if (/china|alibaba|made-in-china|correct wrong|correction/i.test(t)) return "ChatGPT agent mode – it can open the sheet and write the rows itself, and browses Alibaba / Made-in-China well.";
  return "Gemini Deep Research – best on Google Maps / local Indian traders and contractors; export its table to Sheets and paste.";
}
/**
 * The prompts for any AI, as the source lists them: real runs only, with a prompt text; one per title (the newest), a title
 * the MD cancelled stays cancelled unless he ran it since; open first, then done, then cancelled / old.
 */
export function promptsOf(runs: readonly Run[]): Prompt[] {
  const all = runs.filter((r) => r.at && isPrompt(r) && !/trial/i.test(r.run) && r.action.length > 80);
  const skipped = new Set(runs.filter((r) => /^MD not running/i.test(r.md)).map((r) => r.step.trim()));
  const seen = new Set<string>();
  const out: Prompt[] = [];
  for (const r of [...all].reverse()) {
    const k = r.step.trim();
    if (seen.has(k)) continue;
    seen.add(k);
    const ran = /^MD ran it/i.test(r.md);
    const state: PState = ran ? 1 : (skipped.has(k) && !ran) || /^(MD not running|Old)/i.test(r.md) ? 2 : 0;
    const tm = r.result.match(/Trial:\s*run in\s+([A-Za-z]+)/i);
    const fm = r.md.match(/follow-up:\s*([\s\S]+)$/i);
    const cm = r.md.match(/result:\s*(\d+)\s*new,\s*(\d+)\s*with email/i);
    out.push({
      ...r,
      state,
      title: plain(r.step.replace(/^\s*\u{1F916}\s*Prompt for any AI\s*[–-]?\s*/u, "")),
      verdict: verdictOf(r.md),
      counts: cm ? [cm[1], cm[2]] : null,
      trialIn: state === 0 && !r.md.trim() && tm ? tm[1] : "",
      best: bestIn(r),
      next: fm ? plain(fm[1]) : "",
    });
  }
  return out.sort((a, b) => a.state - b.state || (b.trialIn ? 1 : 0) - (a.trialIn ? 1 : 0));
}
/** The line a done prompt shows (the source's wording). */
export function doneLine(p: Prompt): string {
  if (p.state !== 1) return "";
  if (p.verdict?.k === "g") return "Done – nothing more needed";
  if (p.verdict || /\u{1F501}/u.test(p.md)) return p.next ? `Done – do not rerun this tile. Next: run “${p.next}”` : "Done – manager will follow up; nothing for you to rerun";
  return "Run done – manager will check the results";
}
/** The AIs the MD can say he ran a prompt in. */
export const AIS = ["ChatGPT", "Gemini", "DeepSeek", "Perplexity", "Manus", "Other AI"] as const;

// ---- Our replies ("Questions answered") ----
export type Match = "green" | "orange" | "red" | "new";
export type Ours = { at: string; thread: string; vendor: string; answer: string; due: string; msg: string; asked: string; match: Match; basis: string };
export const MATCH: Record<Match, { c: string; bg: string; t: string; s: string }> = {
  green: { c: "#1f8a4c", bg: "#e9f6ee", t: "Same as an answer you confirmed earlier", s: "Same as our confirmed answer" },
  orange: { c: "#c77700", bg: "#fff4e0", t: "Close to a confirmed answer (what differs is shown)", s: "Close to a confirmed answer" },
  red: { c: "#b3261e", bg: "#fdecea", t: "Quite different from a confirmed answer (both shown)", s: "Quite different from a confirmed answer" },
  new: { c: "#64748b", bg: "#f1f5f9", t: "New – manager's own judgement", s: "New – manager's own judgement" },
};
export const oursOf = (r: Rec): Ours => {
  const h = MH.ours;
  const m = col(r, h.match).trim().toLowerCase();
  return { at: col(r, h.at), thread: col(r, h.thread), vendor: col(r, h.vendor), answer: col(r, h.answer), due: col(r, h.due), msg: col(r, h.msg), asked: col(r, h.asked), match: (Object.hasOwn(MATCH, m) ? m : "new") as Match, basis: col(r, h.basis) };
};

// ---- New requirements, closed cards, expected price, misses log ----
export type NewReq = { at: string; item: string; spec: string; qty: string; site: string; by: string; status: string; note: string; saved: string; tab: string };
export const nrOf = (r: Rec): NewReq => {
  const h = MH.nr;
  return { at: col(r, h.at), item: col(r, h.item), spec: col(r, h.spec), qty: col(r, h.qty), site: col(r, h.site), by: col(r, h.by), status: col(r, h.status), note: col(r, h.note), saved: col(r, h.saved), tab: col(r, h.tab).trim() };
};
/** The card key of a new requirement in 'App – Closed Cards' (as the source writes it). */
export const nrKey = (item: string) => "NR: " + item;
export type Miss = { found: string; card: string; what: string; cause: string; fix: string; check: string; last: string };
export const missOf = (r: Rec): Miss => {
  const h = MH.misses;
  return { found: col(r, h.found), card: col(r, h.card), what: col(r, h.what), cause: col(r, h.cause), fix: col(r, h.fix), check: col(r, h.check), last: col(r, h.last) };
};
export const isClosedStatus = (s: string) => /^closed/i.test(s);

// ---- New vendors added (last 14 days) ----
export type NewVendor = { n: string; loc: string; cn: string; by: string; m: string };
export type NewVendorDay = { day: string; t: number; tabs: { tab: string; rows: NewVendor[] }[] };
const MON: Record<string, number> = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
const dayOf = (s: string): Date | null => {
  const m = String(s || "").match(/(\d{1,2})-([A-Z][a-z]{2})-(\d{4})/);
  return m && m[2] in MON ? new Date(+m[3], MON[m[2]], +m[1]) : null;
};
const pick = (h: readonly string[], r: readonly string[], keys: readonly string[]) => {
  for (const k of keys) {
    const i = h.findIndex((x) => x.toLowerCase().trim().startsWith(k));
    if (i >= 0 && String(r[i] ?? "").trim()) return String(r[i]).trim();
  }
  return "";
};
const INDIA = /india|bengal|gujarat|maharashtra|delhi|haryana|tamil|karnataka|pradesh|punjab|rajasthan|odisha|jharkhand|telangana|kerala|bihar/i;
/** One new vendor as a table row: its vendor tab is the Category column (MD 17-Dec-26: one table, not a list per tab). */
export type NewVendorRow = {
  id: string; added: string; category: string; company: string; country: string; location: string;
  kind: string; what: string; phone: string; email: string; website: string; source: string; by: string;
  /** The search's result step (key of the MD's decision); blank for a vendor entered in a vendor tab. */
  search: string;
  /** Use / Don't use / Waiting for MD for a vendor found by the auto search; "In vendor sheet" for one already entered. */
  decision: string;
  /** "Existing vendor" when the company is one of our ERP purchase parties, else "New". */
  existing: string;
  /** The ERP party it matched, "NAME (CODE)". */
  erp: string;
};
const ISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
type Found = { day: string; t: number; tab: string; v: NewVendor; row: NewVendorRow };
function* found(vendorTabs: Record<string, string[][] | null>, now: Date): Generator<Found> {
  const lim = now.getTime() - 14 * 864e5;
  for (const [tab, d] of Object.entries(vendorTabs)) {
    const h = d?.[0];
    if (!h) continue;
    const ia = h.findIndex((x) => /^added on/i.test(String(x).trim()));
    if (ia < 0) continue;
    const ib = h.findIndex((x) => /^added by/i.test(String(x).trim()));
    for (const [ri, r] of d!.slice(1).entries()) {
      const dt = dayOf(r[ia]);
      if (!dt || dt.getTime() < lim) continue;
      const n = plain(pick(h, r, ["company", "name", "vendor", "firm"]));
      if (!n) continue;
      const loc = plain([pick(h, r, ["city"]), pick(h, r, ["state", "region", "country"])].filter(Boolean).join(", "));
      const cn = /china/i.test(loc) ? "China" : INDIA.test(loc) ? "India" : loc ? loc.split(",").pop()!.trim() : "Not stated";
      const by = plain(ib >= 0 ? (r[ib] ?? "") : "");
      const m = plain(pick(h, r, ["services", "products", "type", "machines", "what they"]));
      const day = String(r[ia]).match(/\d{1,2}-[A-Z][a-z]{2}-\d{4}/)![0];
      yield {
        day, t: dt.getTime(), tab, v: { n, loc, cn, by, m },
        row: { id: `${tab}|${ri + 2}`, added: ISO(dt), category: tab, company: n, country: cn, location: loc, kind: plain(pick(h, r, ["maker or trader", "maker / trader"])), what: m,
          phone: plain(pick(h, r, ["phone", "mobile", "contact no"])), email: pick(h, r, ["email", "e-mail", "mail"]),
          website: site(pick(h, r, ["website", "web"])), source: firstUrl(pick(h, r, ["source", "evidence", "machine evidence"])), by, search: "", decision: IN_SHEET, existing: "New", erp: "" },
      };
    }
  }
}
// ---- Vendors found by the website's auto search (MD 17-Dec-26) ----
// The search runs only on the backend (app/api/jobs/khg-search). Each answer is a Markdown table in its result row of
// 'App – Manager Runs'; here it is read back, one vendor per row, with the MD's Use / Don't use from
// 'App – Search Vendor Decisions' (the MD's only role: whether a found vendor is used).
export const DECISIONS = ["Use", "Don't use"] as const;
export type Decision = (typeof DECISIONS)[number];
export const WAITING = "Waiting for MD";
export const IN_SHEET = "In vendor sheet";
const pickKey = (company: string, search: string) => `${company.trim().toLowerCase()}|${search.trim()}`;
/** The MD's decisions by company + search. */
export function decisionsOf(rows: readonly Rec[]): Map<string, { d: string; at: string }> {
  const h = MH.pick, m = new Map<string, { d: string; at: string }>();
  for (const r of rows) {
    const c = col(r, h.company).trim(), q = col(r, h.search).trim();
    if (c && q) m.set(pickKey(c, q), { d: col(r, h.decision).trim(), at: col(r, h.at) });
  }
  return m;
}
const cells = (line: string) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((x) => x.trim());
const NONE = /^(not found|not stated|n\/a|-|–)$/i;
const val = (s: string | undefined) => (s && !NONE.test(s.trim()) ? plain(s) : "");
/** The vendor rows of one result's Markdown table (header row found by its "Company" cell). */
export function tableRows(text: string): Record<string, string>[] {
  const lines = String(text || "").split("\n").filter((l) => l.trim().startsWith("|"));
  const hi = lines.findIndex((l) => /^company$/i.test(cells(l)[0] ?? "") || cells(l).some((c) => /^company$/i.test(c)));
  if (hi < 0) return [];
  const head = cells(lines[hi]).map((c) => c.toLowerCase());
  const out: Record<string, string>[] = [];
  for (const l of lines.slice(hi + 1)) {
    const c = cells(l);
    if (c.every((x) => /^:?-{2,}:?$/.test(x) || !x)) continue;
    const r: Record<string, string> = {};
    head.forEach((k, i) => (r[k] = c[i] ?? ""));
    out.push(r);
  }
  return out;
}
const hv = (r: Record<string, string>, keys: readonly string[]) => {
  for (const k of keys) {
    const f = Object.keys(r).find((x) => x.startsWith(k));
    if (f && r[f]) return r[f];
  }
  return "";
};
const dayIso = (s: string) => {
  const d = dayOf(s);
  return d ? ISO(d) : "";
};
const firstUrl = (s: string) => (s.match(/https?:\/\/[^\s;,)]+/) ?? [""])[0];
const site = (s: string) => {
  const v = val(s);
  if (!v) return "";
  return /^https?:\/\//i.test(v) ? v : /^[\w.-]+\.[a-z]{2,}(\/\S*)?$/i.test(v) ? `https://${v}` : "";
};
/** One row per vendor found by the auto search, with the MD's decision (Waiting for MD until he picks). */
export function searchVendorRows(runs: readonly Run[], decided: Map<string, { d: string; at: string }>): NewVendorRow[] {
  const out: NewVendorRow[] = [];
  const seen = new Set<string>();
  for (const r of runs) {
    if (r.run !== RESULT_RUN) continue;
    const tabs = (r.action.match(/^Vendor tabs:\s*(.+)$/m) ?? ["", ""])[1].trim();
    const what = r.step.replace(/^Result – /, "").replace(/^(Requirement|Prompt for any AI) – /, "");
    for (const v of tableRows(r.action)) {
      const company = val(hv(v, ["company"]));
      if (!company || seen.has(pickKey(company, r.step))) continue;
      seen.add(pickKey(company, r.step));
      const loc = [val(hv(v, ["city"])), val(hv(v, ["state", "country"]))].filter(Boolean).join(", ");
      const cn = /china/i.test(loc) ? "China" : INDIA.test(loc) ? "India" : loc ? loc.split(",").pop()!.trim() : "Not stated";
      const dec = decided.get(pickKey(company, r.step));
      out.push({
        id: `${r.at}|${r.step}|${company}`, added: dayIso(r.at), category: tabs || what, company, country: cn, location: loc,
        kind: val(hv(v, ["maker or trader", "maker", "type"])), what: val(hv(v, ["what they make", "what", "products", "machines"])),
        phone: val(hv(v, ["phone", "mobile"])), email: val(hv(v, ["email", "e-mail"])), website: site(hv(v, ["website", "web"])),
        source: firstUrl(hv(v, ["source"])), by: "Website auto search", search: r.step, existing: "New", erp: "",
        decision: dec && (DECISIONS as readonly string[]).includes(dec.d) ? dec.d : WAITING,
      });
    }
  }
  return out;
}

// ---- Existing vendors (MD 17-Dec-26): a found vendor that is already one of our ERP purchase parties ----
/** The purchase-history tab whose parties count as existing vendors (PURCHASE sheet, ACC_CODE + ACC_NAME). */
export const PARTY_TAB = "ONE PAGER - Party";
export const EXISTING = "Existing vendor";
const FILLER = new Set(["m", "s", "ms", "the", "pvt", "private", "ltd", "limited", "llp", "co", "company", "corp", "corporation", "inc", "india", "and"]);
/** A company name for matching: lower case, no punctuation, no "Pvt Ltd" / "Limited" / "M/s" / "India". */
export const normName = (s: string) =>
  String(s || "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => w && !FILLER.has(w)).join(" ");
export type Parties = { exact: Map<string, string>; list: [string, string][] };
/** ERP parties from the purchase-history rows (header row first), as "NAME (CODE)" by normalised name. */
export function partiesOf(rows: readonly (readonly string[])[] | null | undefined): Parties {
  const exact = new Map<string, string>();
  const h = rows?.[0] ?? [];
  const ic = h.findIndex((x) => /acc_?code/i.test(x)), inm = h.findIndex((x) => /acc_?name/i.test(x));
  if (inm >= 0)
    for (const r of rows!.slice(1)) {
      const name = String(r[inm] ?? "").trim(), k = normName(name);
      if (k && !exact.has(k)) exact.set(k, ic >= 0 && r[ic] ? `${name} (${String(r[ic]).trim()})` : name);
    }
  return { exact, list: [...exact.entries()] };
}
/** The ERP party a company matches: the same name, or one name the start of the other with at least two words and 8 letters. */
export function partyOf(company: string, p: Parties): string {
  const k = normName(company);
  if (!k) return "";
  const hit = p.exact.get(k);
  if (hit) return hit;
  for (const [n, label] of p.list) {
    const [s, l] = n.length < k.length ? [n, k] : [k, n];
    if (s.split(" ").length >= 2 && s.replace(/ /g, "").length >= 8 && (l === s || l.startsWith(s + " "))) return label;
  }
  return "";
}

/** Every vendor added in the last 14 days, newest first (the Purchase manager's "New vendors added" table). */
export const newVendorRows = (vendorTabs: Record<string, string[][] | null>, now: Date): NewVendorRow[] =>
  [...found(vendorTabs, now)].sort((a, b) => b.t - a.t || a.tab.localeCompare(b.tab)).map((f) => f.row);
/** Vendor rows whose "Added on" date is within the last 14 days, by day (newest first) and tab. */
export function newVendorsOf(vendorTabs: Record<string, string[][] | null>, now: Date): NewVendorDay[] {
  const by = new Map<string, { t: number; g: Map<string, NewVendor[]> }>();
  for (const f of found(vendorTabs, now)) {
    if (!by.has(f.day)) by.set(f.day, { t: f.t, g: new Map() });
    const g = by.get(f.day)!.g;
    if (!g.has(f.tab)) g.set(f.tab, []);
    g.get(f.tab)!.push(f.v);
  }
  return [...by.entries()].sort((a, b) => b[1].t - a[1].t).map(([day, v]) => ({ day, t: v.t, tabs: [...v.g.entries()].map(([tab, rows]) => ({ tab, rows })) }));
}

// ---- China card: item-wise split ----
/** The China card (its item-wise split is shown on it). */
export const CHINA_CARD = "China – Caterpillar / Portal / Spooler";
const CHINA_TYPE = Object.keys(RFQ).find((k) => RFQ[k] === CHINA_CARD) ?? "";
export type Split = { cat: number[]; por: number[]; spo: number[]; total: number; mailed: number; replied: number };
/** Known / with email / mailed / replied per item, for the China makers of tab Cable Machinery (as the source counts). */
export function chinaSplit(cable: string[][] | undefined, log: readonly Rec[]): Split | null {
  if (!cable?.length) return null;
  const CN = /China|Guangdong|Jiangsu|Hebei|Zhejiang|Anhui|Sichuan|Shanghai/i,
    CAT = /caterpillar|haul|traction|puller|crawler|capstan|extrusion line/i,
    Y = (v: string | undefined) => /^\s*yes/i.test(String(v || ""));
  const L = log.filter((r) => col(r, "Mail type") === CHINA_TYPE);
  const nk = (s: string) => String(s || "").toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean).slice(0, 2).join(" ");
  const o = { cat: [0, 0, 0, 0], por: [0, 0, 0, 0], spo: [0, 0, 0, 0] };
  let total = 0, mailed = 0, replied = 0;
  for (const r of cable.slice(1)) {
    if (!r[1] || !CN.test(r[3] || "")) continue;
    total++;
    const ems = String(r[6] || "").toLowerCase().split(/[\s,;]+/).filter((e) => e.includes("@"));
    const k = nk(r[1]);
    const m = L.filter((x) => ems.some((e) => col(x, "Sent to").toLowerCase().includes(e)) || (k && nk(col(x, "Company")) === k));
    const isM = m.length > 0, isR = m.some((x) => /^Replied/i.test(col(x, "Reply status")));
    if (isM) mailed++;
    if (isR) replied++;
    const f = { cat: CAT.test(r[4] || ""), por: Y(r[10]) || Y(r[11]), spo: Y(r[9]) };
    for (const g of ["cat", "por", "spo"] as const)
      if (f[g]) {
        const a = o[g];
        a[0]++;
        if (ems.length) a[1]++;
        if (isM) a[2]++;
        if (isR) a[3]++;
      }
  }
  return { ...o, total, mailed, replied };
}

// ---- Everything the Purchase manager shows ----
export type MgrData = {
  runs: Run[];
  ours: Ours[];
  nr: NewReq[];
  misses: Miss[];
  /** Card (RFQ name, or "NR: item") → closed status and when. */
  closed: Record<string, { s: string; at: string }>;
  /** Card → the manager's expected price. */
  exp: Record<string, { price: string; basis: string; upd: string }>;
  newVendors: NewVendorDay[];
  split: Split | null;
  /** Vendor tab of a new requirement → vendors in its list (null: the tab could not be read). */
  nrCounts: Record<string, number | null>;
};
export const emptyMgr = (): MgrData => ({ runs: [], ours: [], nr: [], misses: [], closed: {}, exp: {}, newVendors: [], split: null, nrCounts: {} });

/** The Purchase manager's data from the rows read (pure). */
export function assembleMgr(x: { runs: Rec[]; ours: Rec[]; nr: Rec[]; misses: Rec[]; closed: Rec[]; exp: Rec[]; vendorTabs: Record<string, string[][]>; nrTabs: Record<string, string[][] | null>; log: readonly Rec[]; now: Date }): MgrData {
  const closed: MgrData["closed"] = {};
  for (const r of x.closed) {
    const k = col(r, MH.closed.card).trim();
    if (k) closed[k] = { s: col(r, MH.closed.status), at: col(r, MH.closed.at) };
  }
  const exp: MgrData["exp"] = {};
  for (const r of x.exp) {
    const k = col(r, MH.exp.card).trim();
    if (k) exp[cardOf(k) || k] = { price: col(r, MH.exp.price), basis: col(r, MH.exp.basis), upd: col(r, MH.exp.upd) };
  }
  const nrCounts: MgrData["nrCounts"] = {};
  for (const [t, rows] of Object.entries(x.nrTabs)) nrCounts[t] = rows ? rows.slice(1).filter((r) => String(r[0] ?? "").trim() || String(r[1] ?? "").trim()).length : null;
  return {
    runs: x.runs.map(runOf).filter((r) => r.at),
    ours: x.ours.map(oursOf).filter((o) => o.at || o.vendor),
    nr: x.nr.map(nrOf).filter((n) => n.item),
    misses: x.misses.map(missOf).filter((m) => m.found),
    closed,
    exp,
    newVendors: newVendorsOf({ ...x.nrTabs, ...x.vendorTabs }, x.now),
    split: chinaSplit(x.vendorTabs["Cable Machinery"], x.log),
    nrCounts,
  };
}

/** Marks each row whose company is one of our ERP purchase parties. */
export const markExisting = (rows: NewVendorRow[], p: Parties): NewVendorRow[] =>
  rows.map((r) => {
    const erp = partyOf(r.company, p);
    return erp ? { ...r, existing: EXISTING, erp } : r;
  });
