// Award watch (user, 17-Dec-26): the list of awards, kept as one JSON value in app_setting (no table of its own), its form's save,
// and the daily backend search. Nothing here writes to a contractor. Matching: lib/tables/defs-marketing.ts.
import type Anthropic from "@anthropic-ai/sdk";
import { inTransaction, type Db } from "../tender/sql.ts";
import { AWARD_SEED, AWARDS_KEY, searchPrompt, SEGMENTS, type Award, type Segment } from "./awards-seed.ts";
import { coerceField, type Register, type Values } from "./registers.ts";
import { daysBetween } from "./rules.ts";

const JOB = "market-awards";
const parse = (v: unknown): Award[] => { const x = typeof v === "string" ? JSON.parse(v) : null; return Array.isArray(x) ? x : AWARD_SEED; };
const readAll = async (db: Db, lock = ""): Promise<Award[]> => parse((await db.query(`SELECT value FROM app_setting WHERE key = $1 ${lock}`, [AWARDS_KEY])).rows[0]?.value);
export const listAwards = (db: Db): Promise<Award[]> => readAll(db);
export const readAward = async (db: Db, id: string): Promise<Values | null> => (await readAll(db)).find((a) => a.id === id) ?? null;

/** Changes the list under a lock, with its audit row in the same transaction. */
async function change<T>(db: Db, actor: string, action: string, fn: (list: Award[]) => { list: Award[]; pk: string; changes: unknown; out: T } | { out: T }): Promise<T> {
  return inTransaction(db, async () => {
    await db.query("INSERT INTO app_setting (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING", [AWARDS_KEY, JSON.stringify(AWARD_SEED)]);
    const r = fn(await readAll(db, "FOR UPDATE"));
    if ("list" in r) {
      await db.query("UPDATE app_setting SET value = $2 WHERE key = $1", [AWARDS_KEY, JSON.stringify(r.list)]);
      await db.query("INSERT INTO audit_log (actor, action, table_name, pk, changes) VALUES ($1, $2, $3, $4, $5::jsonb)", [actor, action, AWARDS_KEY, r.pk, JSON.stringify(r.changes)]);
    }
    return r.out;
  });
}
const nextId = (list: Award[]) => Math.max(0, ...list.map((a) => Number(a.id) || 0)) + 1;
export const webLink = (v: unknown) => { try { const u = new URL(String(v)); return /^https?:$/.test(u.protocol) ? u.href : null; } catch { return null; } };

export async function saveAward(db: Db, reg: Register, id: string | null, values: Values, actor: string): Promise<string> {
  const typed: Values = {};
  for (const f of reg.fields) if (!f.syncOnly && f.name in values) typed[f.name] = coerceField(f, values[f.name]);
  if (typed.link && !webLink(typed.link)) throw new Error("Source link: a web address is needed");
  return change(db, actor, id === null ? "INSERT" : "UPDATE", (list) => {
    const old = id === null ? null : list.find((a) => a.id === id);
    if (id !== null && !old) throw new Error("Award not found");
    const next = { found_by: "Typed", ...old, ...typed } as Award & Values;
    for (const f of reg.fields) if (f.required && next[f.name] == null) throw new Error(`${f.label} is needed`);
    next.id = id ?? String(nextId(list));
    const changes = Object.fromEntries(Object.keys(typed).filter((k) => typed[k] !== ((old as Values | null)?.[k] ?? null)).map((k) => [k, { old: (old as Values | null)?.[k] ?? null, new: typed[k] }]));
    if (old && !Object.keys(changes).length) return { out: next.id };
    return { list: old ? list.map((a) => (a.id === id ? next : a)) : [...list, next], pk: next.id, changes, out: next.id };
  });
}

const words = (s: string | null) => (s ?? "").toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9 ]/g, " ").replace(/\b(m s|ltd|limited|pvt|private|llp|co|company|the|india|infra|infrastructure|energy|power)\b/g, " ").split(/\s+/).filter(Boolean);
const firstName = (s: string) => words(s)[0] ?? s.toLowerCase().trim();
/** The same award told by two sources: same first name, dates within 45 days, and the same value (3 %) or, without one, the same client. */
export function sameAward(x: Award, y: Award): boolean {
  if (x.link && x.link === y.link && firstName(x.contractor) === firstName(y.contractor)) return x.value_cr == null || y.value_cr == null || Math.abs(x.value_cr - y.value_cr) <= 0.03 * Math.max(x.value_cr, y.value_cr);
  if (firstName(x.contractor) !== firstName(y.contractor) || Math.abs(daysBetween(x.award_date, y.award_date)) > 45) return false;
  if (x.value_cr != null && y.value_cr != null) return Math.abs(x.value_cr - y.value_cr) <= 0.03 * Math.max(x.value_cr, y.value_cr);
  return (x.utility ?? "").toLowerCase().trim() === (y.utility ?? "").toLowerCase().trim();
}

/** The first two words of a company as an enquiry writes them ("rajesh power"): they must stand in its party name as they are. */
export const partyWords = (s: string) => s.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/^\s*m\/s\.?\s*/, "").replace(/\b(ltd|limited|pvt|private|llp)\b\.?/g, " ").replace(/,/g, " ").trim().split(/\s+/).slice(0, 2).join(" ") || s.toLowerCase();
const str = (v: unknown, max = 300) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
export type Found = { awards: Omit<Award, "id">[]; left: string[] };
/** The search's reply (a JSON list, possibly inside other text) as awards to check. An entry without a company, a date or a web source is left out, with the reason. */
export function readReply(reply: string, segment: Segment, channel: string, today: string): Found {
  const from = reply.indexOf("["), to = reply.lastIndexOf("]");
  let list: unknown;
  try { list = JSON.parse(reply.slice(from, to + 1)); } catch { list = null; }
  if (from < 0 || !Array.isArray(list)) throw new Error("No JSON list was found in the reply");
  const out: Found = { awards: [], left: [] };
  for (const r of list as Record<string, unknown>[]) {
    const contractor = str(r?.contractor, 120), link = webLink(r?.link), date = str(r?.award_date, 10);
    const ms = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00Z`) : NaN, okDate = !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === date && date <= today;
    if (!contractor || !link || !okDate) { out.left.push(`${contractor ?? "An entry"}: ${!contractor ? "no company name" : !link ? "no source link" : "no valid award date"}`); continue; }
    const value = Number(r.value_cr), utility = str(r.utility, 120);
    out.awards.push({ contractor, segment, utility, project: str(r.project), state: str(r.state, 60), scope: str(r.scope, 400), tender_no: str(r.tender_no, 120), consultant: str(r.consultant, 160), contact: str(r.contact, 250), last_date: /^\d{4}-\d{2}-\d{2}$/.test(String(r.last_date)) && !Number.isNaN(Date.parse(String(r.last_date))) ? String(r.last_date) : null, value_cr: r.value_cr != null && Number.isFinite(value) && value > 0 ? value : null, award_date: date!, link, party_words: partyWords(contractor),
      utility_words: utility ? [...new Set([utility.replace(/\([^)]*\)/g, " ").replace(/[,/]/g, " ").replace(/\s+/g, " ").trim(), /\(([^)]+)\)/.exec(utility)?.[1] ?? ""])].filter(Boolean).join(", ") : null,
      check: "To check", follow_up: null, owner: null, cable_from: str(r.cable_from), remark: null, found_by: channel });
  }
  return out;
}

/** Adds what is new; an award already on the list only gets the channel's name beside the others that found it. */
export async function addFound(db: Db, found: Omit<Award, "id">[], channel: string, actor: string): Promise<{ added: number; known: number }> {
  return change(db, actor, "FOUND", (old) => {
    const list = old.map((a) => ({ ...a }));
    let id = nextId(list), known = 0, touched = false;
    const added: string[] = [];
    for (const f of found) {
      const a = { ...f, id: String(id) }, same = list.find((x) => sameAward(x, a));
      if (!same) { list.push(a); added.push(a.id); id++; continue; }
      known++;
      const by = (same.found_by ?? "").split(", ").filter(Boolean);
      if (!by.includes(channel)) { same.found_by = [...by, channel].join(", "); touched = true; }
    }
    const out = { added: added.length, known };
    return added.length || touched ? { list, pk: added.join(",") || "-", changes: { channel, ...out }, out } : { out };
  });
}

type Client = Pick<Anthropic, "messages">;
/** Dealers' buy-leads (IndiaMART, TradeIndia) are behind a sign-in: not searched. */
const SEARCHED = SEGMENTS.slice(0, -1);
/** Distribution EPC every day; the other segments three a day, so each comes up every third day. The first run takes them all. */
export function segmentsOf(today: string, first = false): Segment[] {
  if (first) return SEARCHED;
  const rest = SEARCHED.slice(1), day = Math.floor(Date.parse(`${today}T00:00:00Z`) / 86_400_000), at = (day * 3) % rest.length;
  return [SEARCHED[0], ...[0, 1, 2].map((i) => rest[(at + i) % rest.length])];
}

/** One segment searched by Claude's own web search. Only a link that the search really returned is kept. */
export async function searchSegment(client: Client, segment: Segment, today: string, days = 10): Promise<Found> {
  const until = Date.now() + 230_000; // the job has 300 s
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: searchPrompt(segment, today, days) }];
  const seen = new Set<string>();
  for (let turn = 0; turn < 4; turn++) {
    const msg = await client.messages.create({ model: "claude-haiku-5-5", max_tokens: 6000, thinking: { type: "disabled" }, tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 10 }], messages }, { timeout: Math.max(1_000, until - Date.now()), maxRetries: 0 });
    for (const b of msg.content) if (b.type === "web_search_tool_result" && Array.isArray(b.content)) for (const r of b.content) { const u = webLink(r.url); if (u) seen.add(u); }
    if (msg.stop_reason === "pause_turn") { messages.push({ role: "assistant", content: msg.content as Anthropic.ContentBlockParam[] }); continue; }
    if (!seen.size) { // answered without searching
      messages.push({ role: "assistant", content: msg.content as Anthropic.ContentBlockParam[] }, { role: "user", content: "You have not searched yet. Use the web_search tool now, then answer with only the JSON list." });
      continue;
    }
    const last = msg.content.map((b) => b.type).lastIndexOf("web_search_tool_result");
    const found = readReply(msg.content.slice(last + 1).map((b) => (b.type === "text" ? b.text : "")).join(""), segment, "Claude", today);
    const why = (a: Found["awards"][number]) => (!seen.has(a.link!) ? "its link was not among the search results" : /\blaser power\b/i.test(a.contractor) ? "our own order" : daysBetween(a.award_date, today) > days + 7 ? "older than asked" : null);
    for (const a of found.awards) if (why(a)) found.left.push(`${a.contractor}: ${why(a)}`);
    return { awards: found.awards.filter((a) => !why(a)), left: found.left };
  }
  throw new Error("The search did not finish");
}

/** The daily search, at most once in 19 hours; after a failure, again 15 minutes later at the earliest. */
export async function awardStep(db: Db, client: Client, today: string): Promise<{ ran: boolean; added?: number; known?: number; errors?: string[] }> {
  const claimed = (await db.query(`INSERT INTO sync_state (job, last_success_at, detail) VALUES ($1, now(), '{}'::jsonb) ON CONFLICT (job) DO UPDATE SET last_success_at = now()
    WHERE sync_state.last_success_at IS NULL OR sync_state.last_success_at < now() - interval '19 hours' RETURNING job`, [JOB])).rows;
  if (!claimed.length) return { ran: false };
  const out = { added: 0, known: 0, left: 0, errors: [] as string[] }, first = !(await db.query("SELECT 1 FROM audit_log WHERE table_name = $1 AND action = 'SEARCHED' LIMIT 1", [AWARDS_KEY])).rows.length, segments = segmentsOf(today, first), known = new Set((await readAll(db)).map((a) => a.segment));
  const found = await Promise.allSettled(segments.map(async (s) => searchSegment(client, s, today, known.has(s) ? 10 : 60)));
  for (const [i, f] of found.entries()) {
    if (f.status === "rejected") { out.errors.push(`${segments[i]}: ${f.reason instanceof Error ? f.reason.message.slice(0, 300) : f.reason}`); continue; }
    const r = await addFound(db, f.value.awards, "Claude", "award-watch");
    out.added += r.added; out.known += r.known; out.left += f.value.left.length;
  }
  if (first && !out.errors.length) await db.query("INSERT INTO audit_log (actor, action, table_name, pk, changes) VALUES ('award-watch', 'SEARCHED', $1, '-', $2::jsonb)", [AWARDS_KEY, JSON.stringify({ segments })]);
  await db.query(`UPDATE sync_state SET detail = $2::jsonb${out.errors.length === segments.length ? ", last_success_at = now() - interval '18 hours 45 minutes'" : ""} WHERE job = $1`, [JOB, JSON.stringify({ ...out, segments, at: new Date().toISOString() })]);
  return { ran: true, added: out.added, known: out.known, errors: out.errors };
}
/** When the daily search last ended and how, in words. */
export async function lastSearch(db: Db): Promise<{ text: string; failed: boolean } | null> {
  const d = (await db.query("SELECT detail FROM sync_state WHERE job = $1", [JOB])).rows[0]?.detail as { at?: string; added: number; known: number; left: number; errors: string[]; segments: string[] } | undefined;
  if (!d?.at) return null;
  const at = new Date(d.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
  return { text: `Last automatic search ${at} (${d.segments.join(", ")}): ${d.added} new, ${d.known} already here, ${d.left} left out${d.errors.length ? `. Failed: ${d.errors.join("; ")}` : ""}.`, failed: d.errors.length > 0 };
}
