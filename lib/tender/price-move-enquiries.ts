// The MD's price-move rule on every enquiry (Puja, 17-Dec-26; Deepak Goel's "Quotation Price-Move Trigger - App Structure"): the quoted
// dockets of the Enquiries list enter the rule by themselves (price_quote), one row per ERP quotation line with aluminium. Before this a
// quotation had to be typed on the Price-move page.
//  - Covered, as the list's "Aluminium since quotation" column: quoted within the life cycle, Al or Al Alloy in the raw materials, not
//    Variable, awarded or lost.
//  - Item, quantity and quoted rate: the ERP quotation lines (QTN DUMP). Markups: the docket's item line or Costing inputs; where
//    they are blank, and for an aluminium weight the price list lacks, the costing team's own sheet of that docket (what it was quoted on).
//  - Validity: the enquiry data has none, so quotation date + the validity setting (firm 15 days, lib/flow/rules.ts), or the date a person
//    sets on the docket. After it nothing is drafted.
//  - Nothing is guessed: a line without its aluminium weight, MFG % or base price is left out and the reason is shown on the docket.
// A quotation typed by hand on the Price-move page is never touched.
import { DEFAULT_RULES as FLOW_DEFAULTS } from "../flow/rules.ts";
import type { PrismaClient } from "../generated/prisma/client.ts";
import { addDays } from "./pv.ts";
import {
  aluminiumOf, alPriceOn, bomAluminium, calculation, DEFAULT_SOURCE, decide, fetchTab, markupFactor, priceListHasLayers, readAlPrice, readRules, readSettings, rowsOf, runPriceMove, selectQuotes, sendMail, sheetId,
  type Db, type Mail, type Quote, type RunResult,
} from "./price-move.ts";
import { rmRatesFromTab } from "./sync/typed-tables.ts";

export const AUTO = "enquiries"; // price_quote.created_by of a row made here; "enquiries; validity by <email>" once a person set the date
const VALIDITY_DAYS = "price_move_validity_days", HOLDERS = "price_move_account_emails", SKIPS = "price_move_skips", TEAM = "price_move_team";
export const SETTINGS = { validityDays: VALIDITY_DAYS, holders: HOLDERS } as const;
/** Account holders whose mail address is known; the rest from the setting, else the app's own user of that name. */
const KNOWN: Record<string, string> = { "PUJA AGARWAL": "puja.agarwal@laserpowerinfra.com", "SK TOUHID ALAM": "enquiry@laserpowerinfra.com" };
const nameKey = (s: string) => s.trim().toUpperCase().replace(/\s+/g, " ");
export const isEmail = (s: string) => /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(s);

/** "NAME = address" per line -> map; a line without a good address is returned as bad. */
export function readHolders(text: string): { map: Record<string, string>; bad: string[] } {
  const map: Record<string, string> = {}, bad: string[] = [];
  for (const line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const [name, mail] = line.split("=").map((x) => x?.trim() ?? "");
    if (name && isEmail(mail ?? "")) map[nameKey(name)] = mail.toLowerCase();
    else bad.push(line);
  }
  return { map, bad };
}
const setting = async (db: Db, key: string) => (await rowsOf<{ value: string }>(db, "SELECT value FROM app_setting WHERE key = $1", key))[0]?.value ?? "";
const saveSetting = (db: Db, key: string, value: string) => db.$executeRawUnsafe("INSERT INTO app_setting (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", key, value);
export async function readEnquirySettings(db: Db): Promise<{ validityDays: number; holders: string }> {
  const days = Number(await setting(db, VALIDITY_DAYS));
  const text = await setting(db, HOLDERS);
  return { validityDays: Number.isInteger(days) && days > 0 ? days : FLOW_DEFAULTS.validity.firmDays, holders: text || Object.entries(KNOWN).map(([n, m]) => `${n} = ${m}`).join("\n") };
}

interface Docket { docket: string; quotation: string; day: string; party: string; mail: string | null; holder: string | null; sheet?: string | null; closed: string | null }
interface Line { quotation: string; code: string; item: string; qty: number; um: string; rate: number; contract: string | null }
interface Item { docket: string; code: string; bom: string; pct: Record<string, number | null> }
/** What the costing team's sheet of a docket says per item; kept by its link, so each sheet is read once. */
export interface TeamCopy { link: string; error?: string; items: { code: string; al: number; rms: number; pct: Record<string, number | null> }[] }
export type Skip = { item: string; why: string };
/** A row ready for price_quote. `nth`: the same item may stand twice in a quotation. */
export interface Planned { quotation_no: string; docket_no: string; erp_code: string; nth: number; bom_id: string; party_name: string; party_email: string; item: string; quantity: number; al_qty_per_unit: number; markup_factor: number; margin: number; account_name: string; account_email: string; quote_date: string; validity_date: string; quoted_rate: number; base_al: number }

/** Kilometres and rate per km of an ERP line; null for a unit the aluminium weight (kg/km) does not fit. */
const perKm = (l: Line) => (/^kms?$/i.test(l.um) ? { qty: l.qty, rate: l.rate } : /^(mtrs?|m|meters?|metres?)$/i.test(l.um) ? { qty: l.qty / 1000, rate: l.rate * 1000 } : null);

/** Which ERP quotation lines enter the rule, and why the others do not. Pure. */
export function planQuotes(dockets: Docket[], lines: Line[], items: Item[], al: Map<string, { kg: number; bom: string }>, base: Map<string, number>, validityDays: number, holderMail: (name: string) => string, none = new Set<string>(), team: Record<string, TeamCopy> = {}): { rows: Planned[]; skips: Record<string, Skip[]> } {
  const rows: Planned[] = [], skips: Record<string, Skip[]> = {};
  for (const d of dockets) {
    if (d.closed) continue;
    const skip = (item: string, why: string) => (skips[d.docket] ??= []).push({ item, why });
    for (const no of d.quotation.split(",").map((s) => s.trim()).filter(Boolean)) {
      const own = lines.filter((l) => l.quotation.toUpperCase() === no.toUpperCase());
      if (!own.length) { skip(`Quotation ${no}`, "not in the ERP quotation lines yet"); continue; }
      const seen = new Map<string, number>();
      for (const l of own) {
        const code = l.code.trim().toUpperCase(), name = l.item || code;
        if (l.contract) { skip(name, `ordered: ERP contract ${l.contract}`); continue; }
        const sheet = team[d.docket], own2 = sheet?.items.find((i) => i.code === code), km = perKm(l);
        const a = al.get(code) ?? (own2?.al ? { kg: own2.al, bom: "" } : undefined);
        if (!a) { skip(name, none.has(code) || own2?.rms ? "no aluminium in this item" : `no aluminium weight in the Circulars price list, its BOM or the costing sheet${sheet?.error ? ` (${sheet.error})` : ""}`); continue; }
        if (!km || !(km.rate > 0) || !(km.qty > 0)) { skip(name, `quoted per ${l.um || "unknown unit"}, or without a rate: the aluminium weight is per km`); continue; }
        // the item's own line, the team's sheet for that item, then another item of the docket (the same order in both)
        const lineOf = items.filter((i) => i.docket === d.docket), pct = [lineOf.find((i) => i.code === code && i.pct.mfg != null)?.pct, own2?.pct, lineOf.find((i) => i.pct.mfg != null)?.pct, sheet?.items.find((i) => i.pct.mfg != null)?.pct].find((p) => p?.mfg != null);
        if (pct?.mfg == null) { skip(name, `MFG % is not given on the docket's item lines or in the costing sheet${sheet?.error ? ` (${sheet.error})` : ""}`); continue; }
        const price = base.get(d.day);
        if (!price) { skip(name, `no aluminium price on or before ${d.day}`); continue; }
        const nth = (seen.get(code) ?? 0) + 1;
        seen.set(code, nth);
        const p = { mfg: pct.mfg, prof: pct.prof ?? 0, intt: pct.intt ?? 0, insp: pct.insp ?? 0, ttr: pct.ttr ?? 0, extra: pct.extra ?? 0 };
        const mails = (d.mail ?? "").split(/[,;\s<>()"']+/).filter((m) => isEmail(m) && !/@laserpowerinfra\.com$|^laserentry/i.test(m)); // never our own address as the party's
        rows.push({
          quotation_no: no, docket_no: d.docket, erp_code: code, nth, bom_id: a.bom, party_name: d.party, party_email: mails.join(", "), item: name, quantity: Math.round(km.qty * 1e6) / 1e6,
          al_qty_per_unit: a.kg, markup_factor: markupFactor(p), margin: Math.round((p.mfg + p.prof) * 1e4) / 100, account_name: d.holder ?? "", account_email: d.holder ? holderMail(d.holder) : "",
          quote_date: d.day, validity_date: addDays(d.day, validityDays), quoted_rate: Math.round(km.rate * 100) / 100, base_al: price,
        });
      }
    }
  }
  return { rows, skips };
}

// The same cover as lib/tables/defs-tender.ts PM_COVERED; a docket that leaves it is closed with the reason.
const DOCKETS = `SELECT e.docket_no AS docket, btrim(e.quotation_no) AS quotation, to_char(e.quotation_date, 'YYYY-MM-DD') AS day, coalesce(btrim(e.party_name), '') AS party,
    coalesce(nullif(btrim(t."emailId"), ''), nullif(btrim(e.enquiry_from_email), '')) AS mail, nullif(btrim(e.account_holder), '') AS holder,
    (SELECT btrim(u.data->>'Upload Costing Sheet') FROM sheet_snapshot u WHERE u.sheet_key = 'COST_UPLOAD' AND u.tab_name = 'Cost' AND upper(btrim(u.data->>'ENQ Docket No')) = upper(btrim(e.docket_no))
        AND btrim(coalesce(u.data->>'Upload Costing Sheet', '')) <> '' ORDER BY u.row_no DESC LIMIT 1) AS sheet,
    CASE WHEN nullif(btrim(t."contractNo"), '') IS NOT NULL THEN 'awarded, contract ' || btrim(t."contractNo") WHEN t."LostStillScope" = 'Lost' THEN 'lost'
         WHEN EXISTS (SELECT 1 FROM enquiry_item i WHERE i.docket_no = e.docket_no AND i.deleted_at IS NULL
              AND coalesce(i.offer_basis, CASE WHEN e.price_basis ~* '(variation|variable|(^|[^a-z])pv([^a-z]|$))' THEN 'VARIABLE' END) = 'VARIABLE')
           OR (e.price_basis ~* '(variation|variable|(^|[^a-z])pv([^a-z]|$))' AND NOT EXISTS (SELECT 1 FROM enquiry_item i WHERE i.docket_no = e.docket_no AND i.deleted_at IS NULL)) THEN 'Variable (PV) quotation' END AS closed
  FROM enquiry e JOIN "SmartsheetTender" t ON t."docketNumber" = btrim(e.docket_no)
 WHERE e.deleted_at IS NULL AND nullif(btrim(e.quotation_no), '') IS NOT NULL AND (t."aluminiumPrice" IS NOT NULL OR t."aluminiumAlloyPrice" IS NOT NULL)
   AND e.quotation_date BETWEEN ($1::date - make_interval(months => $2::int)) AND $1::date ORDER BY e.docket_no`;
const num = (v: unknown) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const plain = (v: unknown) => num(String(v ?? "").replace(/,/g, "").trim());

type ReadSheet = (link: string) => Promise<TeamCopy["items"]>;
const AL_NAME = /^(alumi|al[- ]?\d|al\b)/i;
const readTeamSheet: ReadSheet = async (link) => {
  const [{ driveDownload, driveFileId }, { parseTeamSheet }] = await Promise.all([import("./costing-compare.ts"), import("./costing/team-sheet.ts")]);
  const id = driveFileId(link);
  if (!id) throw new Error("not a Drive link");
  return parseTeamSheet(await driveDownload(id)).items.map((i) => ({
    code: (i.itemCode || i.erpName).split("@").pop()!.trim().toUpperCase(), rms: i.rms.length,
    al: Math.round(i.rms.filter((r) => AL_NAME.test(r.name.trim()) && !/foil|tape|mylar/i.test(r.name)).reduce((a, r) => a + r.kg, 0) * 1e6) / 1e6,
    pct: Object.fromEntries(Object.entries(i.pct).map(([k, v]) => [k, v == null ? null : v >= 1 ? v / 100 : v])), // "20%" typed as text reads 20
  }));
};
/** The team's sheets of the dockets that need them, four at a time; a sheet already read at the same link is not read again. */
async function teamCopies(db: Db, need: Docket[], read: ReadSheet): Promise<Record<string, TeamCopy>> {
  let kept: Record<string, TeamCopy> = {};
  try { kept = JSON.parse((await setting(db, TEAM)) || "{}"); } catch { /* read afresh */ }
  const out: Record<string, TeamCopy> = {};
  for (let i = 0; i < need.length; i += 4) await Promise.all(need.slice(i, i + 4).map(async (d) => {
    const link = d.sheet;
    if (!link) return;
    const old = kept[d.docket];
    if (old?.link === link && !old.error) { out[d.docket] = old; return; }
    out[d.docket] = await read(link).then((items) => ({ link, items }), (e) => ({ link, items: [], error: `costing sheet not read: ${e instanceof Error ? e.message.slice(0, 120) : e}` }));
  }));
  return out;
}

export interface SyncResult { dockets: number; lines: number; added: number; updated: number; closed: number; left: number }
/** Brings the covered enquiries into the rule; a quotation that already had a mail keeps its rates and only its addresses follow. */
export async function syncEnquiryQuotes(db: PrismaClient, today: string, read: ReadSheet = readTeamSheet): Promise<SyncResult> {
  const rules = await readRules(db), own = await readEnquirySettings(db), holders = { ...KNOWN, ...readHolders(own.holders).map };
  const dockets = await rowsOf<Docket>(db, DOCKETS, today, rules.lifeMonths);
  const open = dockets.filter((d) => !d.closed), nos = [...new Set(open.flatMap((d) => d.quotation.toUpperCase().split(",").map((s) => s.trim()).filter(Boolean)))];
  const lines = (await rowsOf<Record<string, string | null>>(db, `SELECT btrim(data->>'QUOTATION_NO') AS quotation, btrim(data->>'ITEM_CODE') AS code, btrim(data->>'ITEM_NAME') AS item, data->>'QUOTATION_QTY' AS qty,
      btrim(data->>'UM') AS um, data->>'RATE' AS rate, nullif(btrim(data->>'CONTRACT_NO'), '') AS contract
    FROM sheet_snapshot WHERE sheet_key = 'TENDER_DUMP' AND tab_name = 'QTN DUMP' AND upper(btrim(data->>'QUOTATION_NO')) = ANY($1::text[]) ORDER BY row_no`, nos))
    .map((l): Line => ({ quotation: l.quotation ?? "", code: l.code ?? "", item: l.item ?? "", qty: plain(l.qty) ?? 0, um: l.um ?? "", rate: plain(l.rate) ?? 0, contract: l.contract }));
  const items = (await rowsOf<Record<string, unknown>>(db, `SELECT i.docket_no, upper(btrim(split_part(i.propose_erp_item, '@', 2))) AS code, coalesce(btrim(i.actual_non_chain_bom_id), '') AS bom,
      i.mfg_pct::float8 AS mfg, i.prof_pct::float8 AS prof, i.intt_pct::float8 AS intt, i.insp_pct::float8 AS insp, i.ttr_charges_pct::float8 AS ttr, i.firm_pct::float8 AS extra, c.pct AS typed
    FROM enquiry_item i LEFT JOIN costing_item_input c ON c.item_id = i.id WHERE i.deleted_at IS NULL AND i.docket_no = ANY($1::text[]) ORDER BY i.id`, open.map((d) => d.docket)))
    .map((i): Item => {
      const typed = (i.typed ?? {}) as Record<string, unknown>;
      return { docket: String(i.docket_no), code: String(i.code ?? ""), bom: String(i.bom ?? ""), pct: Object.fromEntries(["mfg", "prof", "intt", "insp", "ttr", "extra"].map((k) => [k, num(typed[k]) ?? num(i[k])])) };
    });
  const codes = [...new Set(lines.map((l) => l.code.toUpperCase()).filter(Boolean))], al = new Map<string, { kg: number; bom: string }>(), none = new Set<string>();
  for (const r of await rowsOf<{ code: string; data: Record<string, string> }>(db, `SELECT upper(btrim(data->>'Item Code')) AS code, data FROM sheet_snapshot
      WHERE sheet_key = 'CIRCULARS' AND tab_name = 'price list' AND upper(btrim(data->>'Item Code')) = ANY($1::text[]) ORDER BY row_no`, codes)) {
    const kg = aluminiumOf(r.data).kg;
    if (kg > 0 && !al.has(r.code)) al.set(r.code, { kg, bom: "" });
    else if (!(kg > 0) && priceListHasLayers(r.data)) none.add(r.code);
  }
  for (const i of items) if (i.bom && i.code && !al.has(i.code)) { const b = await bomAluminium(db, i.bom); if (b) al.set(i.code, { kg: b.kg, bom: i.bom }); }
  const base = new Map<string, number>();
  for (const day of new Set(open.map((d) => d.day))) { const p = await alPriceOn(db, day); if (p) base.set(day, p.price); }
  const users = new Map((await rowsOf<{ name: string; email: string }>(db, "SELECT name, email FROM users WHERE nullif(btrim(name), '') IS NOT NULL AND email ILIKE '%@laserpowerinfra.com'")).map((u) => [nameKey(u.name), u.email]));
  const plan = (team?: Record<string, TeamCopy>) => planQuotes(open, lines, items, al, base, own.validityDays, (n) => holders[nameKey(n)] ?? users.get(nameKey(n)) ?? "", none, team);
  const first = plan(), team = await teamCopies(db, open.filter((d) => first.skips[d.docket]?.some((s) => /^MFG|^no aluminium weight/.test(s.why))), read);
  const { rows, skips } = plan(team);

  return db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock(727217)"); // one sync at a time
    const had = await rowsOf<{ id: number; quotation_no: string; erp_code: string; created_by: string | null; rev: number; mailed: boolean; nth: number }>(tx,
      `SELECT q.id, upper(btrim(q.quotation_no)) AS quotation_no, q.erp_code, q.created_by, q.rev, EXISTS (SELECT 1 FROM price_quote_event e WHERE e.quote_id = q.id) AS mailed,
              row_number() OVER (PARTITION BY upper(btrim(q.quotation_no)), q.erp_code ORDER BY q.id)::int AS nth FROM price_quote q WHERE upper(btrim(q.quotation_no)) = ANY($1::text[])`, nos);
    const auto = (c: string | null) => (c ?? "").startsWith(AUTO), typed = new Set(had.filter((h) => !auto(h.created_by)).map((h) => h.quotation_no));
    let added = 0, updated = 0;
    for (const r of rows) {
      if (typed.has(r.quotation_no.toUpperCase())) continue; // entered by hand: left as it is
      const h = had.find((x) => x.quotation_no === r.quotation_no.toUpperCase() && x.erp_code === r.erp_code && x.nth === r.nth);
      if (!h) {
        await tx.$executeRawUnsafe(`INSERT INTO price_quote (quotation_no, docket_no, erp_code, bom_id, party_name, party_email, item, quantity, unit, al_qty_per_unit, markup_factor, margin, price_basis,
            account_name, account_email, first_quote_date, quote_date, validity_date, quoted_rate, quote_al, base_al, created_by)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'km', $9, $10, $11, 'FIRM', $12, $13, $14::date, $14::date, coalesce((SELECT v.validity_date FROM price_quote v WHERE v.docket_no = $2 AND v.created_by LIKE '${AUTO}; %' LIMIT 1), $15::date), $16, $17, $17, '${AUTO}')`,
          r.quotation_no, r.docket_no, r.erp_code, r.bom_id, r.party_name, r.party_email, r.item, r.quantity, r.al_qty_per_unit, r.markup_factor, r.margin, r.account_name, r.account_email, r.quote_date, r.validity_date, r.quoted_rate, r.base_al);
        added++;
      } else if (h.mailed || h.rev > 1) {
        await tx.$executeRawUnsafe("UPDATE price_quote SET party_email = $2, account_name = $3, account_email = $4 WHERE id = $1", h.id, r.party_email, r.account_name, r.account_email);
      } else {
        updated += await tx.$executeRawUnsafe(`UPDATE price_quote SET bom_id = $2, party_name = $3, party_email = $4, item = $5, quantity = $6, al_qty_per_unit = $7, markup_factor = $8, margin = $9, account_name = $10, account_email = $11,
            first_quote_date = $12::date, quote_date = $12::date, validity_date = CASE WHEN created_by = '${AUTO}' THEN $13::date ELSE validity_date END, quoted_rate = $14, quote_al = $15, base_al = $15, updated_at = now() WHERE id = $1`,
          h.id, r.bom_id, r.party_name, r.party_email, r.item, r.quantity, r.al_qty_per_unit, r.markup_factor, r.margin, r.account_name, r.account_email, r.quote_date, r.validity_date, r.quoted_rate, r.base_al);
      }
    }
    let closed = 0;
    for (const d of dockets.filter((x) => x.closed))
      closed += await tx.$executeRawUnsafe(`UPDATE price_quote SET closed_at = now(), closed_reason = $2, updated_at = now() WHERE docket_no = $1 AND closed_at IS NULL AND created_by LIKE '${AUTO}%'`, d.docket, d.closed);
    await saveSetting(tx, SKIPS, JSON.stringify(skips));
    await saveSetting(tx, TEAM, JSON.stringify(team));
    return { dockets: open.length, lines: rows.length, added, updated, closed, left: Object.values(skips).flat().length };
  }, { maxWait: 10_000, timeout: 120_000 });
}

/** The days the synced rate copy does not have yet, from the live sheet, so the list and the rule read the same price (user, 17-Dec-26). Only adds. */
export async function addNewRates(db: Db, today: string, read = fetchTab): Promise<number> {
  const s = await readSettings(db), id = sheetId(s.sheetUrl);
  if (!id || s.tab !== DEFAULT_SOURCE.tab) return 0;
  const last = (await rowsOf<{ d: string | null }>(db, "SELECT max(rate_date)::text AS d FROM rm_rate WHERE source_tab = $1", s.tab))[0]?.d;
  if (!last || last >= today) return 0;
  const [head = [], ...body] = await read(id, s.tab), names = head.map((h) => String(h ?? "").trim());
  // the first column of a repeated header counts, as in the full sync
  const snap = body.map((r, n) => ({ row_no: n + 2, data: Object.fromEntries(names.map((h, i) => [h, String(r[i] ?? "")] as const).filter(([h], i) => h && names.indexOf(h) === i)) }));
  const fresh = rmRatesFromTab(snap, s.tab, "DATE").filter((r) => r.rate_date > last && r.rate_date <= today);
  if (!fresh.length) return 0;
  return db.$executeRawUnsafe("INSERT INTO rm_rate (rate_date, rm_name, rate, rate_unit, source_tab) SELECT rate_date, rm_name, rate, rate_unit, source_tab FROM jsonb_populate_recordset(null::rm_rate, $1::jsonb) ON CONFLICT DO NOTHING", JSON.stringify(fresh));
}

export type StepResult = { ran: boolean; rates?: number; sync?: SyncResult; run?: RunResult };
/** The whole rule once: new rates, the enquiries, then the drafts. `every` minutes at most, so the 15-minute job can call it freely. */
export async function priceMoveStep(db: PrismaClient, today: string, every = 60, send: (m: Mail) => Promise<string> = sendMail): Promise<StepResult> {
  const claimed = await rowsOf(db, `INSERT INTO sync_state (job, last_success_at, detail) VALUES ('price-move', now(), '{}'::jsonb) ON CONFLICT (job) DO UPDATE SET last_success_at = now()
    WHERE sync_state.last_success_at IS NULL OR sync_state.last_success_at < now() - make_interval(mins => $1::int) RETURNING job`, every);
  if (!claimed.length) return { ran: false };
  const rates = await addNewRates(db, today).catch((e) => { console.error("[PriceMove] rates:", e); return 0; });
  const note = (o: object) => db.$executeRawUnsafe("UPDATE sync_state SET detail = $1::jsonb WHERE job = 'price-move'", JSON.stringify({ ...o, at: new Date().toISOString() }));
  try {
    const sync = await syncEnquiryQuotes(db, today), run = await runPriceMove(db, today, undefined, send);
    await note({ rates, sync, run });
    return { ran: true, rates, sync, run };
  } catch (e) {
    await note({ rates, error: e instanceof Error ? e.message.slice(0, 600) : String(e) }); // shown to an admin on the docket's calculation
    throw e;
  }
}
/** When the rule last ran and how it ended, in words. */
export async function lastStep(db: Db): Promise<{ at: string; text: string; failed: boolean } | null> {
  const d = (await rowsOf<{ detail: { at?: string; error?: string; sync?: SyncResult; run?: RunResult } | null }>(db, "SELECT detail FROM sync_state WHERE job = 'price-move'"))[0]?.detail;
  if (!d?.at) return null;
  const at = new Date(d.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
  if (d.error) return { at, text: d.error, failed: true };
  return { at, text: `${d.sync?.dockets ?? 0} quoted enquiries, ${d.sync?.lines ?? 0} items in the rule, ${d.sync?.left ?? 0} not calculated, ${d.run?.drafts ?? 0} mails drafted${d.run?.errors.length ? `. Errors: ${d.run.errors.slice(0, 3).join("; ")}` : ""}`, failed: !!d.run?.errors.length };
}

// ---- one docket, for the Enquiries tab: the full calculation (section 7 of the MD's note) ----
export interface DocketItem { id: number; item: string; code: string | null; qty: number; rev: number; quoted: number; baseAl: number; quoteAl: number; nowAl: number | null; movePct: number | null; change: number | null; perRupee: number; discount: number; left: number; net: number; next: string }
export interface DocketDraft { id: number; kind: string; movePct: number; alNow: number; at: string; mails: Mail[]; blocked: string | null }
export interface DocketMove {
  quotations: { no: string; date: string; validTill: string; cycleEnd: string; closed: string | null; holder: string; holderMail: string; partyMail: string; items: DocketItem[]; drafts: DocketDraft[]; log: { at: string; kind: string; movePct: number; status: string; by: string | null; error: string | null }[] }[];
  skips: Skip[]; al: number | null; alDate: string; alError: string; rules: { trigger: number; discountShare: number; lifeMonths: number; autoSend: boolean; validityDays: number };
}
const missing = (q: Quote) => [!q.party_email && "the party's email", !q.account_email && `the mail address of the account holder${q.account_name ? ` (${q.account_name})` : ""}`].filter(Boolean).join(" and ") || null;

export async function docketMove(db: Db, docket: string, today: string, price?: { price: number; date: string }): Promise<DocketMove> {
  const [rules, own, quotes, skipText] = [await readRules(db), await readEnquirySettings(db), await rowsOf<Quote>(db, selectQuotes("docket_no = $1"), docket), await setting(db, SKIPS)];
  let al = price ?? null, alError = "";
  // the copy has today's rate after the hourly run: the sheet is read live only when it has not (its API allows few reads a minute)
  if (!al) { const copy = await alPriceOn(db, today); if (copy?.date === today) al = copy; }
  if (!al) try { al = await readAlPrice(db, today); } catch (e) { alError = e instanceof Error ? e.message : String(e); }
  const events = await rowsOf<{ id: number; quote_id: number; at: string; kind: string; move_pct: number; al_now: number; status: string; mails: Mail[] | null; approved_by: string | null; mail_error: string | null }>(db,
    `SELECT e.id, e.quote_id, to_char(e.at AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH24:MI') AS at, e.kind, e.move_pct::float8 AS move_pct, e.al_now::float8 AS al_now, e.status, e.mails, e.approved_by, e.mail_error
       FROM price_quote_event e JOIN price_quote q ON q.id = e.quote_id WHERE q.docket_no = $1 AND e.decision->>'lead' IS NULL ORDER BY e.id DESC`, docket);
  quotes.sort((a, b) => a.id - b.id);
  const quotations = [...new Set(quotes.map((q) => q.quotation_no))].map((no) => {
    const qs = quotes.filter((q) => q.quotation_no === no), f = qs[0], ids = new Set(qs.map((q) => q.id)), ev = events.filter((e) => ids.has(e.quote_id));
    return {
      no, date: f.first_quote_date, validTill: f.validity_date, cycleEnd: calculation(f, null, rules.lifeMonths).lifeCycleEnd, closed: qs.every((q) => q.closed_reason) ? f.closed_reason : null,
      holder: f.account_name, holderMail: f.account_email, partyMail: f.party_email,
      items: qs.map((q): DocketItem => {
        const c = calculation(q, al?.price ?? null, rules.lifeMonths), d = al ? decide(q, al.price, today, rules) : null;
        return {
          id: q.id, item: q.item, code: q.erp_code, qty: q.quantity, rev: q.rev, quoted: q.quoted_rate, baseAl: q.base_al, quoteAl: q.quote_al, nowAl: al?.price ?? null, movePct: c.move == null ? null : Math.round(c.move * 1e4) / 100,
          change: c.rateChangeNow, perRupee: c.perRupee, discount: c.discountOffered, left: c.leftForNegotiation, net: c.netRate,
          next: !d ? "" : d.kind === "NONE" ? `Nothing: ${d.reason}` : d.kind === "RISE" ? `Withdraw and quote again at Rs ${d.newRate.toLocaleString("en-IN")} per km`
            : `Offer Rs ${d.discountNow.toLocaleString("en-IN")} per km, keep Rs ${(Math.round((d.freshFall - d.discountNow) * 100) / 100).toLocaleString("en-IN")} for negotiation`,
        };
      }),
      drafts: ev.filter((e) => e.status === "DRAFT").map((e) => ({ id: e.id, kind: e.kind, movePct: e.move_pct, alNow: e.al_now, at: e.at, mails: e.mails ?? [], blocked: missing(f) })),
      log: ev.filter((e) => e.status !== "DRAFT").map((e) => ({ at: e.at, kind: e.kind, movePct: e.move_pct, status: e.status, by: e.approved_by, error: e.mail_error })),
    };
  });
  let skips: Skip[] = [];
  try { skips = (JSON.parse(skipText || "{}") as Record<string, Skip[]>)[docket] ?? []; } catch { /* nothing recorded yet */ }
  return { quotations, skips, al: al?.price ?? null, alDate: al?.date ?? "", alError, rules: { ...rules, validityDays: own.validityDays } };
}

/** The validity a person reads off the quotation itself, for all its items. Not while a mail waits: that draft was made for the old date. */
export async function setValidity(db: Db, docket: string, quotation: string, day: string, by: string): Promise<string | null> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) return "Give the validity as a date";
  const rows = await rowsOf<{ quote_date: string; waiting: boolean }>(db, `SELECT q.quote_date::text AS quote_date, EXISTS (SELECT 1 FROM price_quote_event e WHERE e.quote_id = q.id AND e.status = 'DRAFT') AS waiting
    FROM price_quote q WHERE q.docket_no = $1 AND q.quotation_no = $2`, docket, quotation);
  if (!rows.length) return "This quotation is not in the price-move rule";
  if (rows.some((r) => day < r.quote_date)) return "The validity is before the quotation date";
  if (rows.some((r) => r.waiting)) return "A mail of this quotation waits for approval: approve or reject it first";
  await db.$executeRawUnsafe(`UPDATE price_quote SET validity_date = $3::date, created_by = CASE WHEN created_by LIKE '${AUTO}%' THEN '${AUTO}; validity by ' || $4 ELSE created_by END, updated_at = now() WHERE docket_no = $1 AND quotation_no = $2`, docket, quotation, day, by);
  return null;
}
