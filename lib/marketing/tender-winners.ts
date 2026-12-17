// Who won the tenders we quoted for (user, 17-Dec-26). Contractors ask us for rates for the same utility tender; one of them, or another, gets the work.
//   1. The enquiries of type Tender that are one tender are put together: the same items with the same quantities, or the same tender number.
//   2. The winner, from the surest source down: a contract with us; the award list (lib/marketing/awards.ts); the web, searched by the backend.
//      Without any of them, a party that later sent a Purchase enquiry for the same utility and item is the likely winner.
// Kept as JSON in app_setting (no table of its own). Nothing here writes to a contractor. The grouping and the decision are pure.
import type Anthropic from "@anthropic-ai/sdk";
import { UTIL_KEY } from "../tables/utility.ts";
import { inTransaction, type Db } from "../tender/sql.ts";
import { listAwards, partyWords, webLink } from "./awards.ts";
import { TENDERS_KEY, type Award } from "./awards-seed.ts";
import { daysBetween } from "./rules.ts";

export const SEARCHES_KEY = "market_tender_winner_web";
const JOB = "tender-winners";
/** Two enquiries of one tender come within this many days of each other. */
const APART = 120;
/** An enquiry is looked back on for this many days. */
const LOOK_BACK = 540;
/** A tender is searched from this many days after its last enquiry (an award takes time), again after AGAIN days, at most TRIES times. */
const WAIT = 30, AGAIN = 21, TRIES = 3;
/** Tenders searched in one run and in one day: each is a few paid web searches. */
const PER_RUN = 4, PER_DAY = 24;

export type TenderEnquiry = {
  docket: string; party: string; partyKey: string; utility: string | null; utilityKey: string; subject: string | null; tenderNo: string | null; day: string; quoted: boolean; contract: string | null;
  holder: string | null; person: string | null; mail: string | null; /** "ITEM CODE#quantity", each once. */ lines: string[]; /** Its first Purchase enquiry after this one for the same utility with one of the same items: docket and day. */ later: { docket: string; day: string } | null;
};
export type Search = { found: boolean; winner: string | null; value_cr: number | null; award_date: string | null; link: string | null; note: string | null; at: string; tries: number };

/** 22.857 or 136 tells tenders apart; 1, 5 or 200 does not. */
const telling = (line: string) => line.split("#")[1].replace(".", "").replace(/^0+|0+$/g, "").length >= 3;
const tenderKey = (no: string | null) => { const k = (no ?? "").toUpperCase().replace(/[^A-Z0-9]/g, ""); return k.length >= 6 && /\d{3}/.test(k) ? k : null; };

/** Enquiries of one tender: most of the shorter list's items are in the other with the same quantity, at least one of them a telling one; or the same tender no. */
export function groupTenders(rows: TenderEnquiry[]): TenderEnquiry[][] {
  const up = rows.map((_, i) => i), find = (i: number): number => (up[i] === i ? i : (up[i] = find(up[i])));
  const near = (a: number, b: number, days: number) => Math.abs(daysBetween(rows[a].day, rows[b].day)) <= days;
  const at = new Map<string, number[]>(), no = new Map<string, number>();
  rows.forEach((r, i) => {
    for (const l of new Set(r.lines)) at.set(l, [...(at.get(l) ?? []), i]);
    const k = tenderKey(r.tenderNo), key = k && `${r.utilityKey}|${k}`;
    if (!key) return;
    const first = no.get(key);
    if (first === undefined) no.set(key, i);
    else if (near(first, i, 365)) up[find(i)] = find(first);
  });
  const shared = new Map<string, { n: number; telling: number }>();
  for (const [line, who] of at) {
    if (who.length > 60) continue; // a line this common says nothing
    for (let a = 0; a < who.length; a++) for (let b = a + 1; b < who.length; b++) {
      const k = `${who[a]},${who[b]}`, s = shared.get(k) ?? { n: 0, telling: 0 };
      s.n++; if (telling(line)) s.telling++;
      shared.set(k, s);
    }
  }
  for (const [k, s] of shared) {
    const [a, b] = k.split(",").map(Number), least = Math.min(rows[a].lines.length, rows[b].lines.length);
    // two utilities named, and different: not one tender, whatever the quantities
    const apart = rows[a].utilityKey && rows[b].utilityKey && rows[a].utilityKey !== rows[b].utilityKey && s.n < 3;
    if (s.telling && s.n >= Math.ceil(least * 0.6) && !apart && near(a, b, APART)) up[find(a)] = find(b);
  }
  const groups = new Map<number, TenderEnquiry[]>();
  rows.forEach((r, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), r]));
  return [...groups.values()].map((g) => g.sort((a, b) => a.day.localeCompare(b.day) || a.docket.localeCompare(b.docket)));
}

const has = (text: string, word: string) => !!word && ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `.includes(` ${word.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `);
const isParty = (name: string, party: string) => has(party, partyWords(name)) || has(name, partyWords(party));
const most = (v: (string | null)[]) => { const n = new Map<string, number>(); for (const x of v) if (x) n.set(x, (n.get(x) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null; };

export const RESULTS = { ours: "Order with us", won: "Winner found", likely: "Likely winner", open: "Not known yet" } as const;
/** One tender as the page shows it. */
export function tenderRow(g: TenderEnquiry[], awards: Award[], searches: Record<string, Search>) {
  const parties = [...new Map(g.map((r) => [r.partyKey, r.party])).values()], first = g[0].day, last = g.at(-1)!.day;
  const utility = most(g.map((r) => r.utility)), about = g.map((r) => `${r.utility ?? ""} ${r.subject ?? ""}`).join(" "), no = g.map((r) => r.tenderNo).find(Boolean) ?? null;
  const search = g.map((r) => searches[r.docket]).filter(Boolean).sort((a, b) => Number(b.found) - Number(a.found) || b.at.localeCompare(a.at))[0] ?? null;
  const ours = g.find((r) => r.contract);
  const award = awards.find((a) => a.check !== "Not relevant" && a.award_date >= first && daysBetween(first, a.award_date) <= 365 && (
    (tenderKey(a.tender_no) && g.some((r) => tenderKey(r.tenderNo) === tenderKey(a.tender_no)))
    || ((a.utility_words ?? "").split(",").some((w) => has(about, w)) && parties.some((p) => (a.party_words ?? a.contractor).split(",").some((w) => has(p, w))))));
  const later = g.filter((r) => r.later).sort((a, b) => a.later!.day.localeCompare(b.later!.day));
  const laterParties = [...new Set(later.map((r) => r.party))];
  let result: string = RESULTS.open, winner: string | null = null, how = search ? `Searched on ${search.at.slice(0, 10)}: no award found${search.note ? `. ${search.note}` : ""}` : null, value: number | null = null, awardDate: string | null = null, link: string | null = null;
  if (ours) { result = RESULTS.ours; winner = ours.party; how = `Contract ${ours.contract}`; }
  else if (award) { result = RESULTS.won; winner = award.contractor; how = `Award list${award.check === "Confirmed" ? "" : ", to check"}`; value = award.value_cr; awardDate = award.award_date; link = award.link; }
  else if (search?.found) { result = RESULTS.won; winner = search.winner; how = `Web search, to check${search.note ? `. ${search.note}` : ""}`; value = search.value_cr; awardDate = search.award_date; link = search.link; }
  else if (later.length) { result = RESULTS.likely; winner = laterParties.slice(0, 3).join("; "); how = `Sent a purchase enquiry for the same utility and item later: ${later.slice(0, 3).map((r) => r.later!.docket).join(", ")}`; }
  const mine = winner ? g.filter((r) => isParty(winner!, r.party) || laterParties.includes(r.party) && result === RESULTS.likely) : [];
  const step = result === RESULTS.ours ? "Order received" : result === RESULTS.open ? null : result === RESULTS.likely ? "Ask the party if it got the work"
    : !mine.length ? "Contact the winner: it did not ask us" : mine.some((r) => r.quoted) ? "Follow up our quotation with the winner" : "Quote to the winner: its enquiry is not quoted";
  return {
    id: g[0].docket, utility, tenderNo: no, subject: [...g].reverse().find((r) => r.subject)?.subject?.slice(0, 200) ?? null, parties: parties.join("; "), partyCount: parties.length,
    quoted: [...new Set(g.filter((r) => r.quoted).map((r) => r.party))].join("; ") || null, notQuoted: [...new Set(g.filter((r) => !r.quoted).map((r) => r.party))].join("; ") || null,
    dockets: g.map((r) => r.docket).join(", "), items: Math.max(...g.map((r) => r.lines.length)), firstDate: first, lastDate: last, year: last.slice(0, 4),
    result, winner, how, valueCr: value, awardDate, step, person: most([...mine, ...g].map((r) => r.person ?? r.holder)), mail: mine.map((r) => r.mail).filter(Boolean).at(-1) ?? null, link,
  };
}
export type TenderRow = ReturnType<typeof tenderRow>;

/** The contractors' tender enquiries of the last LOOK_BACK days: not GeM (a portal), not a utility asking for itself, not our own company. Items from the ERP quotation, else the enquiry's lines. */
export async function readTenderEnquiries(db: Db, today: string): Promise<TenderEnquiry[]> {
  const { rows } = await db.query(`
    WITH e AS MATERIALIZED (SELECT btrim(e.docket_no) AS docket, btrim(e.party_name) AS party, ${UTIL_KEY("e.party_name")} AS pk, nullif(btrim(e.utility), '') AS utility, ${UTIL_KEY("e.utility")} AS uk, lower(btrim(coalesce(e.enquiry_category, ''))) AS type,
             coalesce(nullif(btrim(t."emailSubjectLine"), ''), nullif(btrim(e.email_subject), '')) AS subject, nullif(btrim(e.enquiry_tender_no), '') AS no, e.enquiry_date AS day, upper(nullif(btrim(e.quotation_no), '')) AS q,
             nullif(btrim(t."contractNo"), '') AS contract, nullif(btrim(e.account_holder), '') AS holder, nullif(btrim(t."allocatedTo"), '') AS person, nullif(btrim(coalesce(t."emailId", e.enquiry_from_email)), '') AS mail
        FROM enquiry e LEFT JOIN "SmartsheetTender" t ON t."docketNumber" = btrim(e.docket_no)
       WHERE e.deleted_at IS NULL AND nullif(btrim(e.smartsheet_docket_no), '') IS NULL AND nullif(btrim(e.party_name), '') IS NOT NULL AND e.enquiry_date >= $1::date - $2::int),
    x AS MATERIALIZED (SELECT * FROM e WHERE type = 'tender' AND pk <> uk AND pk <> '' AND party !~* '(gem\\)|e-marketplace|^laser power)'),
    ql AS (SELECT q, array_agg(DISTINCT l) AS lines FROM (SELECT upper(btrim(data->>'QUOTATION_NO')) AS q, upper(btrim(data->>'ITEM_CODE')) || '#' || trim_scale((data->>'QUOTATION_QTY')::numeric) AS l FROM sheet_snapshot
            WHERE sheet_key = 'TENDER_DUMP' AND tab_name = 'QTN DUMP' AND upper(btrim(data->>'QUOTATION_NO')) IN (SELECT q FROM x) AND data->>'QUOTATION_QTY' ~ '^[0-9]+(\\.[0-9]+)?$' AND nullif(btrim(data->>'ITEM_CODE'), '') IS NOT NULL) y GROUP BY 1),
    il AS (SELECT btrim(i.docket_no) AS docket, array_agg(DISTINCT coalesce(nullif(upper(btrim(split_part(i.propose_erp_item, '@', 2))), ''), ${UTIL_KEY("i.party_item_name")}) || '#' || trim_scale(i.qty)) AS lines
             FROM enquiry_item i WHERE i.deleted_at IS NULL AND i.qty > 0 AND btrim(i.docket_no) IN (SELECT docket FROM x) GROUP BY 1)
    SELECT x.docket, x.party, x.pk, x.utility, x.uk, x.subject, x.no, to_char(x.day, 'YYYY-MM-DD') AS day, x.q IS NOT NULL AS quoted, x.contract, x.holder, x.person, x.mail, coalesce(ql.lines, il.lines, '{}') AS lines
      FROM x LEFT JOIN ql ON ql.q = x.q LEFT JOIN il ON il.docket = x.docket ORDER BY x.day, x.docket`, [today, LOOK_BACK]);
  // Purchase enquiries with their item codes, to see which party came back to buy
  const codes = (lines: string[]) => new Set(lines.map((l) => l.split("#")[0]));
  const bought = new Map<string, { docket: string; day: string; codes: Set<string> }[]>();
  for (const p of (await db.query(`
    WITH p AS MATERIALIZED (SELECT btrim(e.docket_no) AS docket, ${UTIL_KEY("e.party_name")} || '|' || ${UTIL_KEY("e.utility")} AS key, ${UTIL_KEY("e.utility")} AS uk, to_char(e.enquiry_date, 'YYYY-MM-DD') AS day, upper(nullif(btrim(e.quotation_no), '')) AS q
        FROM enquiry e WHERE e.deleted_at IS NULL AND lower(btrim(e.enquiry_category)) = 'purchase' AND e.enquiry_date >= $1::date - $2::int),
    c AS (SELECT p.docket, upper(btrim(s.data->>'ITEM_CODE')) AS code FROM sheet_snapshot s JOIN p ON p.q = upper(btrim(s.data->>'QUOTATION_NO')) WHERE s.sheet_key = 'TENDER_DUMP' AND s.tab_name = 'QTN DUMP'
          UNION SELECT p.docket, upper(btrim(split_part(i.propose_erp_item, '@', 2))) FROM enquiry_item i JOIN p ON p.docket = btrim(i.docket_no) WHERE i.deleted_at IS NULL)
    SELECT p.docket, p.key, p.day, array_agg(c.code) AS codes FROM p JOIN c ON c.docket = p.docket WHERE c.code <> '' AND length(p.uk) > 2 AND p.uk <> 'open market' GROUP BY 1, 2, 3 ORDER BY p.day, p.docket`, [today, LOOK_BACK])).rows)
    bought.set(p.key, [...(bought.get(p.key) ?? []), { docket: p.docket, day: p.day, codes: new Set(p.codes as string[]) }]);
  return rows.map((r) => {
    const asked = codes(r.lines), back = bought.get(`${r.pk}|${r.uk ?? ""}`)?.find((p) => p.day > r.day && daysBetween(r.day, p.day) <= 240 && [...p.codes].some((c) => asked.has(c)));
    return { docket: r.docket, party: r.party, partyKey: r.pk, utility: r.utility, utilityKey: r.uk ?? "", subject: r.subject, tenderNo: r.no, day: r.day, quoted: r.quoted, contract: r.contract, holder: r.holder, person: r.person, mail: r.mail, lines: r.lines,
      later: back ? { docket: back.docket, day: back.day } : null };
  });
}

const prompt = (g: TenderEnquiry[], today: string) => {
  const row = tenderRow(g, [], {});
  return `You find out who won a power utility tender in India. Today is ${today}.

The tender, as contractors described it when they asked us for cable and conductor rates:
- Utility / client: ${row.utility ?? "not given"}
- Tender number: ${row.tenderNo ?? "not given"}
- Subject of their mails: ${[...new Set(g.map((r) => r.subject).filter(Boolean))].slice(0, 4).join(" | ") || "not given"}
- Contractors who asked us: ${row.parties}
- They asked between ${row.firstDate} and ${row.lastDate}

Use the web_search tool first, two to five searches with different words, before you answer. Search for the award: letter of award, work order, BSE or NSE filing, the utility's award or financial bid result, power sector news. The winner may be one of these contractors or another company.

Rules:
- The award must be of THIS tender: same utility, same work or place, dated after ${row.firstDate}. A similar award of another package is not it.
- Never guess. If no source you opened names the winner, found is false.
- note: in one short sentence, what ties the award to this tender, or what you did find.

When the searches are done, end with this JSON:
{"found": true, "winner": "company", "value_cr": 123.45 or null, "award_date": "YYYY-MM-DD" or null, "link": "https://... of the source", "note": "..."}`;
};
/** The search's reply; a winner without a link that the search really returned, or that is the utility or us, is not taken. */
export function readWinner(reply: string, seen: Set<string>, g: TenderEnquiry[], today: string): Omit<Search, "at" | "tries"> {
  const none = (note: string | null) => ({ found: false, winner: null, value_cr: null, award_date: null, link: null, note });
  let r: Record<string, unknown>;
  try { r = JSON.parse(reply.slice(Math.max(0, reply.lastIndexOf('{"found"')), reply.lastIndexOf("}") + 1)); } catch { return none("The search gave no readable answer"); }
  const note = typeof r.note === "string" && r.note.trim() ? r.note.trim().slice(0, 300) : null;
  if (r.found !== true) return none(note);
  const winner = typeof r.winner === "string" ? r.winner.trim().slice(0, 120) : "", link = webLink(r.link), date = /^\d{4}-\d{2}-\d{2}$/.test(String(r.award_date)) && !Number.isNaN(Date.parse(String(r.award_date))) ? String(r.award_date) : null, value = Number(r.value_cr);
  if (!winner || !link || !seen.has(link)) return none("A winner was named without a source that could be checked");
  if (/\blaser power\b/i.test(winner) || g.some((x) => x.utility && isParty(winner, x.utility))) return none("The name given was not a contractor's");
  if (date && (date < g[0].day || date > today)) return none("The award found is of another date");
  return { found: true, winner, value_cr: r.value_cr != null && value > 0 ? value : null, award_date: date, link, note };
}

type Client = Pick<Anthropic, "messages">;
async function searchWinner(client: Client, g: TenderEnquiry[], today: string): Promise<Omit<Search, "at" | "tries">> {
  const until = Date.now() + 150_000, seen = new Set<string>(), messages: Anthropic.MessageParam[] = [{ role: "user", content: prompt(g, today) }];
  for (let turn = 0; turn < 4; turn++) {
    const msg = await client.messages.create({ model: "claude-haiku-5-5", max_tokens: 2000, thinking: { type: "disabled" }, tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 5 }], messages }, { timeout: Math.max(1_000, until - Date.now()), maxRetries: 0 });
    for (const b of msg.content) if (b.type === "web_search_tool_result" && Array.isArray(b.content)) for (const r of b.content) { const u = webLink(r.url); if (u) seen.add(u); }
    if (msg.stop_reason === "pause_turn") { messages.push({ role: "assistant", content: msg.content as Anthropic.ContentBlockParam[] }); continue; }
    if (!seen.size) { // answered without searching: told to search; not counted as a search when it still does not
      messages.push({ role: "assistant", content: msg.content as Anthropic.ContentBlockParam[] }, { role: "user", content: "You have not searched yet. Use the web_search tool now, then answer with the JSON." });
      continue;
    }
    const last = msg.content.map((b) => b.type).lastIndexOf("web_search_tool_result");
    return readWinner(msg.content.slice(last + 1).map((b) => (b.type === "text" ? b.text : "")).join(""), seen, g, today);
  }
  throw new Error("The search did not finish");
}

/** Which tenders to search now: something to search by, quoted by us, the winner not known, old enough; several contractors first, then the latest. */
export function toSearch(groups: TenderEnquiry[][], rows: TenderRow[], searches: Record<string, Search>, today: string): TenderEnquiry[][] {
  return groups.map((g, i) => ({ g, row: rows[i], s: g.map((r) => searches[r.docket]).filter(Boolean).sort((a, b) => b.at.localeCompare(a.at))[0] }))
    .filter(({ g, row, s }) => (row.result === RESULTS.open || row.result === RESULTS.likely) && row.quoted && (row.tenderNo || (row.utility && !/open market/i.test(row.utility) && row.subject))
      && daysBetween(g.at(-1)!.day, today) >= WAIT && (!s || (s.tries < TRIES && daysBetween(s.at.slice(0, 10), today) >= AGAIN)))
    .sort((a, b) => Number(!!a.s) - Number(!!b.s) || b.row.partyCount - a.row.partyCount || b.row.lastDate.localeCompare(a.row.lastDate)).map((x) => x.g);
}

const setting = async <T>(db: Db, key: string, none: T, lock = ""): Promise<T> => { const v = (await db.query(`SELECT value FROM app_setting WHERE key = $1 ${lock}`, [key])).rows[0]?.value; return v ? (JSON.parse(v) as T) : none; };
const keep = (db: Db, key: string, value: unknown) => db.query("INSERT INTO app_setting (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [key, JSON.stringify(value)]);

/** One run: the tenders are put together again from the enquiries of now, a few are searched, the list is kept. At most every 20 minutes. */
export async function winnersStep(db: Db, client: Client, today: string): Promise<{ ran: boolean; tenders?: number; searched?: number; found?: number; errors?: string[] }> {
  const claimed = (await db.query(`INSERT INTO sync_state (job, last_success_at, detail) VALUES ($1, now(), '{}'::jsonb) ON CONFLICT (job) DO UPDATE SET last_success_at = now()
    WHERE sync_state.last_success_at IS NULL OR sync_state.last_success_at < now() - interval '20 minutes' RETURNING detail`, [JOB])).rows;
  if (!claimed.length) return { ran: false };
  const was = claimed[0].detail as { day?: string; today?: number } | null, spent = was?.day === today ? was.today ?? 0 : 0;
  const groups = groupTenders(await readTenderEnquiries(db, today)), awards = await listAwards(db), searches = await setting<Record<string, Search>>(db, SEARCHES_KEY, {});
  const rowsOf = (s: Record<string, Search>) => groups.map((g) => tenderRow(g, awards, s));
  let rows = rowsOf(searches);
  await keep(db, TENDERS_KEY, rows); // shown at once; the searches follow
  const pick = toSearch(groups, rows, searches, today).slice(0, Math.max(0, Math.min(PER_RUN, PER_DAY - spent))), errors: string[] = [];
  // counted before they are made: a run that is cut off has spent them too
  await db.query(`UPDATE sync_state SET detail = $2::jsonb WHERE job = $1`, [JOB, JSON.stringify({ day: today, today: spent + pick.length })]);
  const got = await Promise.allSettled(pick.map((g) => searchWinner(client, g, today)));
  const fresh: Record<string, Search> = {};
  for (const [i, r] of got.entries()) {
    if (r.status === "rejected") { errors.push(`${pick[i][0].docket}: ${r.reason instanceof Error ? r.reason.message.slice(0, 200) : r.reason}`); continue; }
    const before = pick[i].map((x) => searches[x.docket]?.tries ?? 0);
    fresh[pick[i][0].docket] = { ...r.value, at: new Date().toISOString(), tries: Math.max(0, ...before) + 1 };
  }
  if (Object.keys(fresh).length) {
    const all = await inTransaction(db, async () => { const x = { ...(await setting<Record<string, Search>>(db, SEARCHES_KEY, {}, "FOR UPDATE")), ...fresh }; await keep(db, SEARCHES_KEY, x); return x; });
    rows = rowsOf(all);
    await keep(db, TENDERS_KEY, rows);
  }
  const found = Object.values(fresh).filter((s) => s.found).length, waiting = toSearch(groups, rows, { ...searches, ...fresh }, today).length;
  await db.query(`UPDATE sync_state SET detail = $2::jsonb WHERE job = $1`, [JOB, JSON.stringify({ day: today, today: spent + pick.length, at: new Date().toISOString(), searched: pick.length, found, waiting, errors })]);
  return { ran: true, tenders: rows.length, searched: pick.length, found, errors };
}
/** The last run, in words. */
export async function winnersStatus(db: Db): Promise<{ text: string; failed: boolean } | null> {
  const d = (await db.query("SELECT detail FROM sync_state WHERE job = $1", [JOB])).rows[0]?.detail as { at?: string; today: number; waiting: number; errors: string[] } | undefined;
  if (!d?.at) return null;
  return { text: `Last run ${new Date(d.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}: ${d.today} of up to ${PER_DAY} tenders searched on the web that day, ${d.waiting} waiting${d.errors.length ? `. Failed: ${d.errors.join("; ")}` : ""}.`, failed: d.errors.length > 0 };
}
