// Whom other cable makers supplied, read by the backend from their own public websites (user, 17-Dec-26): supply lists, client pages and
// performance certificates (web page, PDF, scanned PDF, picture). Output: the Market intelligence tabs "Competitors' buyers" and "Their supplies".
//
// How a run works (GET /api/jobs/maker-supplies, every 15 minutes): (1) the next makers' sites are walked and their likely documents queued;
// (2) documents are read, the makers in turn, until the time or the day's limit is over. A site is walked again after 30 days, and a
// document is read again only when it changed.
// Manners: only the maker's own public pages, as its robots.txt allows, one request at a time, under our own name; a site that refuses is
// noted and left alone. No sign-in, no form, no way around a block.
// People: no names are kept, and of contacts only the buyer's office as the certificate prints it (office, designation, the
// telephone or mobile and the email printed on it). Old supplies count too: an old contact is still a way in (user, 17-Dec-26).
import { createHash } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { Db } from "../tender/sql.ts";
import { partyWords } from "./awards.ts";
import { MAKERS, SUPPLIES_KEY, SUPPLIES_STATE_KEY, type Maker, type Supply } from "./makers.ts";
import { daysBetween } from "./rules.ts";

const JOB = "maker-supplies", AGENT = "LaserMarketDesk";
const UA = `Mozilla/5.0 (compatible; ${AGENT}/1.0; +https://www.laserpowerinfra.com)`;
const MAX_KM = 10_000; // more than that in one order is a value or metres read as km
const DAY_LIMIT = 600, WALKS = 12, READERS = 8, MAX_PAGES = 30, MAX_DOCS = 60, MAX_BYTES = 30_000_000, AGAIN_DAYS = 30, TRIES = 3;

type Doc = { maker: string; url: string; tries: number };
type State = { /** Rows read by an older reader are read again. */ v: number; day: string; read: number; queue: Doc[]; makers: Record<string, { at: string; docs: number; note: string | null }>; docs: Record<string, { maker?: string; hash: string; at: string; rows: number; note: string | null }> };
const READER = 2; // 2: an order value is no longer taken for km (17-Dec-26)
const EMPTY: State = { v: READER, day: "", read: 0, queue: [], makers: {}, docs: {} };
type Client = Pick<Anthropic, "messages">;
export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

// ── the site ──
const hostOf = (u: string) => new URL(u).hostname.replace(/^www\./, "");
const sameSite = (u: string, site: string) => { try { const x = new URL(u), h = hostOf(site); return /^https?:$/.test(x.protocol) && (x.hostname === h || x.hostname.endsWith(`.${h}`)); } catch { return false; } };

/** May this path be read, by the site's robots.txt: our own group if it names us, else "*"; the longest rule wins, Allow on a tie. */
export function robotsAllow(robots: string, url: string): boolean {
  const groups: { agents: string[]; rules: [boolean, string][] }[] = [];
  let open = false;
  for (const line of robots.split(/\r?\n/)) {
    const m = /^\s*(user-agent|allow|disallow)\s*:\s*([^#]*)/i.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase(), value = m[2].trim();
    if (key === "user-agent") { if (!open) groups.push({ agents: [], rules: [] }); groups.at(-1)!.agents.push(value.toLowerCase()); open = true; continue; }
    open = false;
    if (value) groups.at(-1)?.rules.push([key === "allow", value]);
  }
  const ours = groups.filter((g) => g.agents.includes(AGENT.toLowerCase())), rules = (ours.length ? ours : groups.filter((g) => g.agents.includes("*"))).flatMap((g) => g.rules);
  const u = new URL(url), path = u.pathname + u.search;
  const hit = rules.filter(([, p]) => new RegExp(`^${p.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\$(?!$)/g, "\\$")}`).test(path)).sort((a, b) => b[1].length - a[1].length || Number(b[0]) - Number(a[0]))[0];
  return hit ? hit[0] : true;
}

/** One GET that never leaves the maker's site, redirects included. */
async function get(url: string, site: string, fetcher: Fetcher): Promise<{ type: string; bytes: Uint8Array; url: string }> {
  for (let at = url, hop = 0; hop < 5; hop++) {
    if (!sameSite(at, site)) throw new Error("leads to another website");
    const r = await fetcher(at, { redirect: "manual", headers: { "user-agent": UA, accept: "text/html,application/pdf,image/*" }, signal: AbortSignal.timeout(40_000) });
    const to = r.status >= 300 && r.status < 400 && r.headers.get("location");
    if (to) { at = new URL(to, at).href; continue; }
    if (!r.ok) throw new Error(`answered ${r.status}`);
    if (Number(r.headers.get("content-length") ?? 0) > MAX_BYTES) throw new Error("is larger than 30 MB");
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (bytes.length > MAX_BYTES) throw new Error("is larger than 30 MB");
    return { type: (r.headers.get("content-type") ?? "").toLowerCase(), bytes, url: at };
  }
  throw new Error("redirects without end");
}
async function robotsOf(site: string, fetcher: Fetcher): Promise<string> {
  try { return new TextDecoder().decode((await get(new URL("/robots.txt", site).href, site, fetcher)).bytes).slice(0, 200_000); }
  catch (e) { if (/answered 4(04|10)/.test(String(e))) return ""; throw e; } // none there: everything may be read
}

const WANTED = /perform|credential|client|customer|suppl(y|ies)[ _-]*(list|record|histor|refer)|reference|testimonial|project|track[ _-]*record|company[ _-]*profile|corporate[ _-]*(profile|brochure)|order[ _-]*(list|execut)|approval|certificat/i;
const SURE = /perform|credential|client|customer|suppl(y|ies)[ _-]*(list|record|histor|refer)|reference|testimonial|track[ _-]*record|company[ _-]*profile|order[ _-]*(list|execut)/i;
const NOT = /\biso\b|iso[ _-]*\d|\bbis\b|nabl|rohs|\bce\b|\bul[ _-]?\d|policy|privacy|terms|annual[ _-]*report|financ|investor|quarter|agm\b|career|login|cart|csr|shareholding|postal/i;
const entity: Record<string, string> = { amp: "&", nbsp: " ", lt: "<", gt: ">", quot: '"', "#39": "'", "#038": "&", "#8217": "'", "#8211": "-" };
export const textOf = (html: string) => html.replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, " ").replace(/<\/(p|div|tr|li|h\d|section|table)>|<br\s*\/?>/gi, "\n").replace(/<\/t[dh]>/gi, " | ").replace(/<[^>]+>/g, " ")
  .replace(/&(#?\w+);/g, (m, k) => entity[k] ?? m).replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
/** The page's links and pictures, each with its words. */
export function linksOf(html: string, base: string): { url: string; words: string }[] {
  const out: { url: string; words: string }[] = [];
  const add = (href: string | undefined, words: string) => { try { const u = new URL((href ?? "").replace(/&amp;/g, "&"), base); u.hash = ""; out.push({ url: u.href, words: `${words} ${decodeURIComponent(u.pathname)}`.replace(/\s+/g, " ") }); } catch { /* not a link */ } };
  for (const m of html.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) add(m[1], `${textOf(m[2])} ${/alt\s*=\s*["']([^"']*)/i.exec(m[2])?.[1] ?? ""}`);
  for (const m of html.matchAll(/<(?:iframe|embed|img)\b[^>]*>/gi)) add(/(?:data-src|src)\s*=\s*["']([^"']+)/i.exec(m[0])?.[1], /alt\s*=\s*["']([^"']*)/i.exec(m[0])?.[1] ?? "");
  return out;
}
const FILE = /\.(pdf|jpe?g|png|webp)$/i, OTHER = /\.(zip|docx?|xlsx?|pptx?|mp4|css|js|ico|svg|gif|xml)$/i;

/** Walks one maker's site, at most two links deep and 30 pages, and gives the documents worth reading, the surest first. */
export async function findDocuments(maker: Maker, fetcher: Fetcher, until: number, pause = 500): Promise<string[]> {
  const robots = await robotsOf(maker.site, fetcher), may = (u: string) => sameSite(u, maker.site) && robotsAllow(robots, u);
  const docs = new Map<string, number>(), seen = new Set<string>(), pages: { url: string; depth: number; wanted: boolean }[] = [{ url: maker.site, depth: 0, wanted: false }];
  for (const u of maker.start ?? []) if (may(u)) { if (FILE.test(new URL(u).pathname)) docs.set(u, 3); else pages.push({ url: u, depth: 1, wanted: true }); }
  let failed: unknown = null, opened = 0;
  while (pages.length && seen.size < MAX_PAGES && Date.now() < until) {
    pages.sort((a, b) => Number(b.wanted) - Number(a.wanted) || a.depth - b.depth);
    const p = pages.shift()!;
    if (seen.has(p.url) || !may(p.url)) continue;
    seen.add(p.url);
    try {
      const r = await get(p.url, maker.site, fetcher);
      opened++;
      if (!r.type.includes("html")) continue;
      const html = new TextDecoder().decode(r.bytes);
      if (p.wanted) docs.set(p.url, 2);
      for (const l of linksOf(html, r.url)) {
        if (!may(l.url) || NOT.test(l.words)) continue;
        const path = new URL(l.url).pathname;
        if (FILE.test(path)) { if (SURE.test(l.words) || (p.wanted && /certificat|approval|project|order/i.test(l.words))) docs.set(l.url, SURE.test(l.words) ? 3 : 1); }
        else if (!OTHER.test(path) && p.depth < 2 && WANTED.test(l.words)) pages.push({ url: l.url, depth: p.depth + 1, wanted: SURE.test(l.words) || /project|certificat/i.test(l.words) });
      }
    } catch (e) { failed = e; }
    await new Promise((r) => setTimeout(r, pause));
  }
  if (!opened && !docs.size) throw failed ?? new Error("no page may be read (robots.txt)");
  return [...docs].sort((a, b) => b[1] - a[1]).slice(0, MAX_DOCS).map(([u]) => u);
}

// ── one document ──
const Row = z.object({
  buyer: z.string().describe("The organisation that bought or was supplied, without its office or place"), kind: z.enum(["Utility", "EPC contractor", "Industry", "Railway", "Dealer", "Other"]),
  country: z.string().nullable(), product: z.string().nullable().describe("Cable or conductor, with size and voltage as written"), qty_km: z.number().nullable().describe("Length in km, only where the text or the column's heading says km, m or metres (metres converted). A value in rupees, Rs, lakh, US$ or a column headed Value / Amount is not a quantity: null"),
  order_value: z.string().nullable().describe("The order's value with its currency, as written"),
  year: z.number().nullable().describe("Year of the order, supply or certificate"), project: z.string().nullable(), order_no: z.string().nullable(), certificate: z.boolean().describe("True if this is a certificate the buyer issued"),
  office: z.string().nullable().describe("Issuing office and its postal address, from the buyer's letterhead"), designation: z.string().nullable().describe("Designation of the signatory, never the name"),
  phone: z.string().nullable().describe("The buyer's telephone or mobile numbers as printed on its letterhead or stamp"), email: z.string().nullable().describe("The buyer's office email from its letterhead"),
});
const Rows = z.object({ supplies: z.array(Row) });
const ask = (maker: string) => `This is from the website of ${maker}, a cable and conductor maker. List whom it supplied with cable or conductor: one entry per order, certificate or named client.
Rules:
- Copy what is written; never guess or add. What is not written is null.
- The buyer is the organisation supplied, never ${maker} itself, its own group, a test laboratory, a bank, a certifying body (ISO, BIS, UL) or a raw material supplier.
- Phone, email and office are the buyer's, from its letterhead or stamp; never ${maker}'s own. Leave every person's name out.
- A large figure without a unit is an order value, not a length.
- Leave out supplies of anything but cable, wire or conductor. Nothing there: an empty list.`;

const hash = (b: Uint8Array | string) => createHash("sha256").update(b).digest("hex").slice(0, 24);
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ");
const s = (v: string | null, max = 200) => v?.replace(/\s+/g, " ").trim().slice(0, max) || null;
const NONE = /^(n\/?a|nil|none|null|not (stated|mentioned|given|available)|-+)$/i;
const clean = (v: string | null, max?: number) => { const x = s(v, max); return x && !NONE.test(x) ? x : null; };
/** The numbers as printed; a scrap too short to dial is dropped. */
const phones = (v: string | null) => clean(v, 160)?.split(/[,;/]|\s{2,}/).map((x) => x.trim()).filter((x) => x.replace(/\D/g, "").length >= 6).join(", ") || null;
const email = (v: string | null) => /[^\s<>,;:]+@[^\s<>,;]+\.[a-z]{2,}/i.exec(v ?? "")?.[0].toLowerCase() ?? null;

type Part = { text: string } | { pdf: string } | { image: string; media: "image/jpeg" | "image/png" | "image/webp" };
async function readPart(client: Client, maker: Maker, part: Part, until: number): Promise<z.infer<typeof Row>[]> {
  const left = until - Date.now();
  if (left < 5_000) throw new Error("ran out of time");
  const block: Anthropic.ContentBlockParam = "text" in part ? { type: "text", text: `<page>\n${part.text}\n</page>` } : "pdf" in part ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: part.pdf } } : { type: "image", source: { type: "base64", media_type: part.media, data: part.image } };
  const msg = await client.messages.create({ model: "claude-haiku-5-5", max_tokens: 8000, thinking: { type: "disabled" }, output_config: { format: zodOutputFormat(Rows) }, messages: [{ role: "user", content: [block, { type: "text", text: ask(maker.name) }] }] }, { timeout: Math.min(left, 120_000), maxRetries: 1 });
  if (msg.stop_reason === "max_tokens" && "text" in part && part.text.length > 2_000) { // a long list: in two halves, cut at a line
    const mid = part.text.indexOf("\n", part.text.length / 2), cut = mid > 0 ? mid : Math.floor(part.text.length / 2);
    return (await Promise.all([part.text.slice(0, cut), part.text.slice(cut)].map((text) => readPart(client, maker, { text }, until)))).flat();
  }
  if (msg.stop_reason === "max_tokens" || msg.stop_reason === "refusal") throw new Error(`reader stopped early (${msg.stop_reason})`);
  const rows = Rows.parse(JSON.parse(msg.content.map((b) => (b.type === "text" ? b.text : "")).join(""))).supplies;
  if (!("text" in part)) return rows;
  const hay = plain(part.text);
  return rows.filter((r) => hay.includes(plain(r.buyer).trim().split(" ").slice(0, 2).join(" "))); // a buyer the page does not name is not kept
}

/** A document cut for the reader: text by 18,000 characters; a PDF's pages without text (scans) eight at a time, as they look. */
export async function partsOf(type: string, url: string, bytes: Uint8Array): Promise<Part[]> {
  const cut = (text: string) => { const out: Part[] = []; for (let i = 0; i < text.length && out.length < 30; ) { const end = i + 18_000 >= text.length ? text.length : Math.max(text.lastIndexOf("\n", i + 18_000), i + 9_000); out.push({ text: text.slice(i, end) }); i = end; } return out; };
  const path = new URL(url).pathname.toLowerCase(), b64 = (b: Uint8Array) => Buffer.from(b).toString("base64");
  if (type.includes("pdf") || path.endsWith(".pdf")) {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const { text } = await extractText(await getDocumentProxy(bytes.slice()), { mergePages: false });
    const scans = text.flatMap((t, i) => (t.replace(/\s/g, "").length < 80 ? [i] : [])).slice(0, 96), parts = cut(text.filter((t) => t.replace(/\s/g, "").length >= 80).join("\n"));
    if (scans.length) {
      const { PDFDocument } = await import("pdf-lib");
      const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
      for (let i = 0; i < scans.length; i += 8) {
        const some = await PDFDocument.create();
        for (const p of await some.copyPages(src, scans.slice(i, i + 8))) some.addPage(p);
        const out = await some.save();
        if (out.length < 20_000_000) parts.push({ pdf: b64(out) });
      }
    }
    return parts;
  }
  const media = (["image/jpeg", "image/png", "image/webp"] as const).find((m) => type.includes(m));
  if (media) return bytes.length > 15_000 && bytes.length < 5_000_000 ? [{ image: b64(bytes), media }] : []; // an icon or a logo has nothing to read
  return type.includes("html") ? cut(textOf(new TextDecoder().decode(bytes))) : [];
}

export async function readDocument(client: Client, maker: Maker, url: string, today: string, before: string | undefined, fetcher: Fetcher, until: number): Promise<{ hash: string; rows: Supply[] | null }> {
  const got = await get(url, maker.site, fetcher);
  const key = hash(got.type.includes("html") ? textOf(new TextDecoder().decode(got.bytes)) : got.bytes);
  if (key === before) return { hash: key, rows: null };
  const parts = await partsOf(got.type, got.url, got.bytes), read: z.infer<typeof Row>[] = [];
  for (let i = 0; i < parts.length; i += 4) read.push(...(await Promise.all(parts.slice(i, i + 4).map((p) => readPart(client, maker, p, until)))).flat());
  const own = partyWords(maker.name).split(" ")[0], rows = new Map<string, Supply>(), thisYear = Number(today.slice(0, 4));
  for (const r of read) {
    const buyer = clean(r.buyer, 140);
    if (!buyer || /\blaser power\b/i.test(buyer) || plain(buyer).trim().split(" ")[0] === own) continue;
    const year = r.year && r.year >= 1950 && r.year <= thisYear ? Math.round(r.year) : null;
    const row: Supply = { maker: maker.name, buyer, buyer_words: partyWords(buyer), kind: r.kind, country: clean(r.country, 60), product: clean(r.product), qty_km: r.qty_km && r.qty_km > 0 && r.qty_km <= MAX_KM ? r.qty_km : null, value: clean(r.order_value, 60), year, project: clean(r.project), order_no: clean(r.order_no, 120),
      certificate: r.certificate, office: clean(r.office), designation: clean(r.designation, 80), phone: phones(r.phone), email: email(r.email), link: url, found_on: today };
    rows.set([buyer, row.order_no, row.product, row.qty_km, year, row.project].join("|").toLowerCase(), row);
  }
  return { hash: key, rows: [...rows.values()] };
}

// ── the job ──
const load = async <T>(db: Db, key: string, none: T): Promise<T> => { const v = (await db.query("SELECT value FROM app_setting WHERE key = $1", [key])).rows[0]?.value; return v ? (JSON.parse(v) as T) : none; };
const save = (db: Db, key: string, value: unknown) => db.query("INSERT INTO app_setting (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [key, JSON.stringify(value)]);
const words = (e: unknown) => (e instanceof Error ? (e.name === "TimeoutError" ? "took too long" : e.message) : String(e)).slice(0, 200);

/** One run. Only one at a time: the row in sync_state is the lock, and a run that died frees it after ten minutes. */
export async function suppliesStep(db: Db, client: Client, today: string, o: { budgetMs?: number; fetcher?: Fetcher; makers?: readonly Maker[]; pause?: number } = {}): Promise<{ ran: boolean; read?: number; found?: number; waiting?: number }> {
  const claimed = (await db.query(`INSERT INTO sync_state (job, last_success_at, detail) VALUES ($1, now(), '{"busy":true}'::jsonb) ON CONFLICT (job) DO UPDATE SET last_success_at = now(), detail = '{"busy":true}'::jsonb
    WHERE sync_state.detail->>'busy' IS DISTINCT FROM 'true' OR sync_state.last_success_at < now() - interval '10 minutes' RETURNING job`, [JOB])).rows;
  if (!claimed.length) return { ran: false };
  const until = Date.now() + (o.budgetMs ?? 270_000), fetcher = o.fetcher ?? fetch, makers = o.makers ?? MAKERS;
  const st: State = { ...EMPTY, v: 1, ...(await load<Partial<State>>(db, SUPPLIES_STATE_KEY, { v: READER })) };
  if (st.v !== READER) { Object.assign(st, { v: READER, read: 0, queue: [], makers: {}, docs: {} }); await save(db, SUPPLIES_KEY, []); }
  if (st.day !== today) { st.day = today; st.read = 0; }
  let read = 0, found = 0, writing = Promise.resolve();
  const alone = (fn: () => Promise<unknown>) => (writing = writing.then(async () => { await fn(); })); // one write at a time: each rewrites a whole list
  const budget = o.budgetMs ?? 270_000, busy = new Map<string, number>();
  try {
    // 1. a few makers' sites at once (one request at a time on each): those never opened first, then those due again
    const due = makers.filter((m) => !st.makers[m.name] || daysBetween(st.makers[m.name].at, today) >= AGAIN_DAYS).sort((a, b) => (st.makers[a.name]?.at ?? "").localeCompare(st.makers[b.name]?.at ?? "")).slice(0, WALKS);
    await Promise.all(due.map(async (m) => {
      try {
        const urls = (await findDocuments(m, fetcher, Date.now() + Math.min(budget / 4, 60_000), o.pause)).filter((url) => !st.queue.some((d) => d.url === url));
        st.queue.push(...urls.map((url) => ({ maker: m.name, url, tries: 0 })));
        st.makers[m.name] = { at: today, docs: urls.length, note: urls.length ? null : "no supply list or certificate found" };
      } catch (e) { st.makers[m.name] = { at: today, docs: 0, note: words(e) }; }
    }));
    await save(db, SUPPLIES_STATE_KEY, st);
    // 2. the documents, a few at once: the next one is always of the maker with the fewest read so far, so no maker waits for another's long list
    const readOf = (name: string) => (busy.get(name) ?? 0) * 1000 + Object.values(st.docs).filter((d) => d.maker === name).length;
    const next = () => {
      const free = st.queue.filter((d) => !busy.get(d.maker)); // one document at a time from one site
      const name = [...new Set(free.map((d) => d.maker))].sort((a, b) => readOf(a) - readOf(b))[0], i = st.queue.findIndex((d) => d.maker === name);
      return name === undefined ? undefined : st.queue.splice(i, 1)[0];
    };
    const reader = async () => {
      while (st.read < DAY_LIMIT && until - Date.now() > budget / 3) {
        const doc = next();
        if (!doc) return;
        const maker = makers.find((m) => m.name === doc.maker);
        if (!maker) continue; // taken off the list since
        st.read++;
        busy.set(doc.maker, 1);
        try {
          const r = await readDocument(client, maker, doc.url, today, st.docs[doc.url]?.hash, fetcher, until);
          read++;
          const { rows } = r;
          if (rows) {
            await alone(async () => save(db, SUPPLIES_KEY, [...(await load<Supply[]>(db, SUPPLIES_KEY, [])).filter((x) => x.link !== doc.url), ...rows]));
            found += rows.length;
          }
          st.docs[doc.url] = { maker: doc.maker, hash: r.hash, at: today, rows: rows ? rows.length : st.docs[doc.url].rows, note: null };
        } catch (e) {
          if (doc.tries + 1 < TRIES) st.queue.push({ ...doc, tries: doc.tries + 1 });
          else st.docs[doc.url] = { maker: doc.maker, hash: "", at: today, rows: 0, note: words(e) };
        }
        busy.delete(doc.maker);
        await alone(() => save(db, SUPPLIES_STATE_KEY, st));
      }
    };
    await Promise.all(Array.from({ length: READERS }, reader));
  } finally {
    await save(db, SUPPLIES_STATE_KEY, st);
    await db.query("UPDATE sync_state SET detail = $2::jsonb WHERE job = $1", [JOB, JSON.stringify({ at: new Date().toISOString(), read, found })]);
  }
  return { ran: true, read, found, waiting: st.queue.length };
}

/** How far the reading is, in words, for the page. */
export async function suppliesStatus(db: Db): Promise<string> {
  const st: State = { ...EMPTY, ...(await load<Partial<State>>(db, SUPPLIES_STATE_KEY, {})) };
  const done = MAKERS.filter((m) => st.makers[m.name]), shut = done.filter((m) => st.makers[m.name].note), bad = Object.values(st.docs).filter((d) => d.note).length;
  if (!done.length) return "The backend has not read any maker's website yet: it starts with its next run.";
  const by = new Map<string, number>();
  for (const d of Object.values(st.docs)) if (d.rows && d.maker) by.set(d.maker, (by.get(d.maker) ?? 0) + d.rows);
  const got = [...by].sort((a, b) => b[1] - a[1]).map(([m, n]) => `${m} ${n}`).join(", ");
  return `Websites opened: ${done.length} of ${MAKERS.length}. Documents read: ${Object.keys(st.docs).length - bad}, waiting: ${st.queue.length}${bad ? `, not readable: ${bad}` : ""}.${got ? ` Supplies found: ${got}.` : ""}${shut.length ? ` Nothing from: ${shut.map((m) => `${m.name} (${st.makers[m.name].note})`).join("; ")}.` : ""}`;
}
