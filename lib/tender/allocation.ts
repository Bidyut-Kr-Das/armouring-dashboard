// Puja's rule, and only she changes it (Puja, 18-Dec-26: a rule she gives overrides anyone else's; d7deaa0, which kept every already-named
// enquiry where it was, was reverted on her word).
// Who gets an enquiry of the two account holders (Puja, 17-Dec-26; before that a plain round-robin, laser-tender lib/tenderAllocation.ts):
//   1. a party whose order has come to us -> ORDER_OWNER, all its enquiries, also those another assignee held;
//   2. any other party -> the assignee who already has that party (most of its enquiries; then the latest);
//   3. a party nobody has -> the assignees (table tender_assignee) in turn, and from then on that party stays with him.
// A name that is not an assignee (a marketing person put there by hand) is never replaced, nor is one chosen by hand in this app, except by rule 1.
// Until the cut-over laser-tender still allocates in its own database and its daily copy can bring that in (lib/tender/sync/laser-db.ts): what the
// rule set is put back, and an enquiry dated RULE_FROM or later that came in allocated there is given by the rule.
// Run as soon as an enquiry is here (Puja, 17-Dec-26): every 5 minutes by /api/jobs/allocate-enquiries, which first reads the new Smartsheet rows, after an
// enquiry is entered in the app or made from a mail, and by the daily job; no button (Puja, 17-Dec-26). Each change is written to audit_log.
import type { PrismaClient } from "../generated/prisma/client.ts";
import { UTIL_KEY } from "../tables/utility.ts";
import { inTransaction, prismaDb, type Db } from "./sql.ts";
import { isLaserTender } from "./laser-tender.ts";

/** Who looks after the parties that have given us an order (Puja, 17-Dec-26). */
export const ORDER_OWNER = "PRITIKANA";
/** Enquiries from this day on are the rule's, also when laser-tender allocated them first. */
export const RULE_FROM = "2026-12-18";
const VIA = "Allocation rule";

// tenderAllocation.ts:4-6
export const TENDER_ALLOCATION_ACCOUNT_HOLDERS = ["PUJA AGARWAL", "SK TOUHID ALAM"] as const;
export const TENDER_ALLOCATION_CATEGORIES = ["null", "tender", "budgetary", "purchase"] as const;

export type TenderAllocationCategory = (typeof TENDER_ALLOCATION_CATEGORIES)[number];
export type TenderAllocationAssignee = string;

export interface TenderAllocationRow {
  id: string;
  docketNumber: string | null;
  accountHolder: string | null;
  tenderPurchase: string | null;
  allocatedTo: string | null;
  /** The party's name reduced for matching (UTIL_KEY); "" = no name. */
  party?: string;
  /** Enquiry date, YYYY-MM-DD. */
  date?: string | null;
  /** The name this rule last gave the docket. */
  given?: string | null;
  /** Somebody allocated it by hand in this app. */
  byHand?: boolean;
  /** The enquiry's own type (enquiry.enquiry_category). */
  category?: string | null;
}

export type AllocationReason = "order" | "party" | "new party" | "restored";
export interface TenderAllocationAssignment {
  id: string;
  docketNumber: string | null;
  accountHolder: string | null;
  tenderPurchase: string | null;
  category: TenderAllocationCategory;
  before: { allocatedTo: string | null };
  after: { allocatedTo: TenderAllocationAssignee };
  reason: AllocationReason;
}

export interface TenderAllocationPlan {
  assignees: string[];
  totalMatched: number;
  totalUpdated: number;
  byCategory: Record<TenderAllocationCategory, { total: number; skipped: number } & Record<TenderAllocationAssignee, number>>;
  rows: TenderAllocationAssignment[];
}

// tenderAllocation.ts:36-43
export function classifyTenderPurchase(value: string | null): TenderAllocationCategory {
  const normalized = value?.trim().toLowerCase() ?? "";
  if (!normalized) return "null";
  if (normalized.includes("budgetary") || normalized.includes("bugetary")) return "budgetary";
  if (normalized.includes("tender")) return "tender";
  if (normalized.includes("purchase")) return "purchase";
  return "null";
}

// tenderAllocation.ts:45-51
function emptyPlan(assignees: string[]): TenderAllocationPlan["byCategory"] {
  return Object.fromEntries(
    TENDER_ALLOCATION_CATEGORIES.map((category) => [category, { total: 0, skipped: 0, ...Object.fromEntries(assignees.map((a) => [a, 0])) }]),
  ) as TenderAllocationPlan["byCategory"];
}

// tenderAllocation.ts:53-56
function compareDocket(a: TenderAllocationRow, b: TenderAllocationRow): number {
  return (a.docketNumber ?? "").localeCompare(b.docketNumber ?? "", undefined, { numeric: true, sensitivity: "base" }) || a.id.localeCompare(b.id);
}

const NO_ASSIGNEES = "No assignees configured (table tender_assignee is empty)";


const names = (v: string | null) => (v ?? "").split(",").map((n) => n.trim().toUpperCase()).filter(Boolean);

/** The pure part: what changes, by category and docket. `turn` = how many new parties have been given in turn before. */
export function planAllocation(rows: TenderAllocationRow[], turn: number, assignees: string[], orderParties: ReadonlySet<string> = new Set()): TenderAllocationPlan {
  if (assignees.length === 0) throw new Error(NO_ASSIGNEES);
  const known = new Map(assignees.map((a) => [a.trim().toUpperCase(), a]));
  const outsider = (r: TenderAllocationRow) => names(r.allocatedTo).some((n) => !known.has(n) && n !== ORDER_OWNER);
  const ordered = (r: TenderAllocationRow) => !!r.party && orderParties.has(r.party);
  /** Allocated by laser-tender's own turn, not by this rule or a person here. */
  const foreign = (r: TenderAllocationRow) => !r.given && !r.byHand && !!r.date && r.date >= RULE_FROM;

  const out: { row: TenderAllocationRow; to: string; reason: AllocationReason }[] = [], open: TenderAllocationRow[] = [];
  // Who has which party: assignee -> his enquiries of it, and the latest of them.
  const holders = new Map<string, Map<string, { n: number; last: string }>>();
  const holds = (party: string | undefined, who: string, date: string | null | undefined) => {
    if (!party) return;
    const of = holders.get(party) ?? new Map<string, { n: number; last: string }>(), h = of.get(who) ?? { n: 0, last: "" };
    holders.set(party, of.set(who, { n: h.n + 1, last: (date ?? "") > h.last ? date! : h.last }));
  };
  for (const r of [...rows].sort(compareDocket)) {
    const now = names(r.allocatedTo);
    if (isLaserTender(r.tenderPurchase, r.category)) continue; // government utility / Laser Tender: never allocated (Puja, 21-Dec-26)
    if (outsider(r)) continue;
    if (ordered(r)) {
      if (r.allocatedTo?.trim() !== ORDER_OWNER) out.push({ row: r, to: ORDER_OWNER, reason: r.given === ORDER_OWNER ? "restored" : "order" });
    } else if (r.given && r.allocatedTo?.trim() !== r.given && !r.byHand) {
      out.push({ row: r, to: r.given, reason: "restored" });
      holds(r.party, r.given, r.date);
    } else if (!now.length || foreign(r)) open.push(r);
    else for (const n of now) holds(r.party, known.get(n)!, r.date);
  }
  const category = (c: TenderAllocationCategory) => open.filter((r) => classifyTenderPurchase(r.tenderPurchase) === c);
  for (const r of TENDER_ALLOCATION_CATEGORIES.flatMap(category)) {
    const held = [...(holders.get(r.party ?? "") ?? [])].sort(([a, x], [b, y]) => y.n - x.n || y.last.localeCompare(x.last) || a.localeCompare(b))[0]?.[0];
    // laser-tender gave a new party to someone: he keeps it
    const there = names(r.allocatedTo).map((n) => known.get(n)!)[0];
    const to = held ?? there ?? assignees[turn++ % assignees.length];
    if (r.allocatedTo?.trim() !== to) out.push({ row: r, to, reason: held || there ? "party" : "new party" });
    holds(r.party, to, r.date);
  }

  const byCategory = emptyPlan(assignees);
  const assignments = TENDER_ALLOCATION_CATEGORIES.flatMap((c) => out.filter((x) => classifyTenderPurchase(x.row.tenderPurchase) === c).map(({ row, to, reason }): TenderAllocationAssignment => {
    byCategory[c].total += 1;
    byCategory[c][to] = (byCategory[c][to] ?? 0) + 1;
    return { id: row.id, docketNumber: row.docketNumber, accountHolder: row.accountHolder, tenderPurchase: row.tenderPurchase, category: c, before: { allocatedTo: row.allocatedTo }, after: { allocatedTo: to }, reason };
  }));
  return { assignees, totalMatched: assignments.length, totalUpdated: 0, byCategory, rows: assignments };
}

/**
 * laser-tender lib/enquiryRead.ts:55-70: enquiries of these account holders with no SmartsheetTender row yet (mail-created,
 * or synced before the legacy sync saw them) get one, or nothing could allocate them. Returns how many were created.
 */
export async function ensureTenderRows(db: Pick<PrismaClient, "$executeRaw">, accountHolders: readonly string[]): Promise<number> {
  return db.$executeRaw`
    INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "partyName", "accountHolder", "tenderPurchase", "enquiryDate")
    SELECT gen_random_uuid()::text, now(), btrim(e.docket_no), NULLIF(btrim(e.party_name), ''), NULLIF(btrim(e.account_holder), ''),
           NULLIF(btrim(e.enquiry_category), ''), to_char(e.enquiry_date, 'YYYY-MM-DD')
      FROM enquiry e
     WHERE e.deleted_at IS NULL AND btrim(e.account_holder) = ANY(${[...accountHolders]}::text[])
       AND NOT EXISTS (SELECT 1 FROM "SmartsheetTender" t WHERE t."docketNumber" = btrim(e.docket_no))
    ON CONFLICT ("docketNumber") DO NOTHING`;
}

export const FILLED = (v: string) => `nullif(nullif(btrim(${v}), ''), '0')`;
const DUMP = (tab: string) => `sheet_snapshot WHERE sheet_key = 'TENDER_DUMP' AND tab_name = '${tab}'`;
/** SQL: every ERP quotation number (upper case, as q) that became a contract. */
export const WON_SQL = `SELECT upper(btrim(data->>'QUOTATION_NO')) AS q FROM ${DUMP("CONT DUMP")} AND ${FILLED("data->>'QUOTATION_NO'")} IS NOT NULL
                              UNION SELECT upper(btrim(data->>'QUOTATION_NO')) FROM ${DUMP("QTN DUMP")} AND ${FILLED("data->>'QUOTATION_NO'")} IS NOT NULL AND ${FILLED("data->>'CONTRACT_NO'")} IS NOT NULL`;
/**
 * The parties whose order has come to us, by UTIL_KEY: the customers of ERP's sales contract report and its earlier copy, the client of every ERP
 * quotation that became a contract, and the party of every enquiry with a contract or such a quotation. Not our own company.
 */
export async function readOrderParties(db: Db): Promise<Set<string>> {
  const { rows } = await db.query(`
    WITH won AS MATERIALIZED (${WON_SQL}),
         n AS (SELECT data->>'Customer Name' AS name FROM sheet_snapshot WHERE sheet_key = 'SC_MC_IC' AND tab_name = 'SC REPORT'
               UNION SELECT "customerName" FROM "SalesContract"
               UNION SELECT data->>'CLIENT' FROM ${DUMP("QTN DUMP")} AND upper(btrim(data->>'QUOTATION_NO')) IN (SELECT q FROM won)
               UNION SELECT e.party_name FROM enquiry e LEFT JOIN "SmartsheetTender" t ON t."docketNumber" = btrim(e.docket_no)
                WHERE e.deleted_at IS NULL AND (${FILLED('t."contractNo"')} IS NOT NULL OR upper(btrim(e.quotation_no)) IN (SELECT q FROM won)))
    SELECT DISTINCT ${UTIL_KEY("name")} AS party FROM n WHERE ${UTIL_KEY("name")} !~ '^(laser power|0?$)'`);
  return new Set(rows.map((r) => String(r.party)));
}

export async function createTenderAllocationPlan(client: PrismaClient | null, db: Db): Promise<TenderAllocationPlan> {
  const assignees = (await db.query(`SELECT name FROM tender_assignee ORDER BY name`)).rows.map((r) => String(r.name)); // in the order of turns
  if (assignees.length === 0) throw new Error(NO_ASSIGNEES); // tenderAllocation.ts:69-70: before any row is created
  if (client) await ensureTenderRows(client, TENDER_ALLOCATION_ACCOUNT_HOLDERS);
  const rows = (await db.query(
    `WITH last AS (SELECT DISTINCT ON (pk) pk, changes->'allocatedTo'->>'new' AS name, changes->>'via' = $2 AS rule FROM audit_log
                    WHERE table_name = 'SmartsheetTender' AND changes ? 'allocatedTo' ORDER BY pk, at DESC, id DESC)
     SELECT t.id, t."docketNumber", t."accountHolder", t."tenderPurchase", t."allocatedTo", to_char(e.enquiry_date, 'YYYY-MM-DD') AS date, e.enquiry_category AS category,
            ${UTIL_KEY(`coalesce(nullif(btrim(e.party_name), ''), t."partyName")`)} AS party,
            CASE WHEN l.rule THEN l.name END AS given, coalesce(NOT l.rule, l.pk IS NOT NULL) AS "byHand"
       FROM "SmartsheetTender" t LEFT JOIN enquiry e ON btrim(e.docket_no) = t."docketNumber" AND e.deleted_at IS NULL LEFT JOIN last l ON l.pk = t."docketNumber"
      WHERE t."accountHolder" = ANY($1::text[])`, [[...TENDER_ALLOCATION_ACCOUNT_HOLDERS], VIA])).rows as TenderAllocationRow[];
  const turn = (await db.query(`SELECT count(*)::int AS n FROM audit_log WHERE table_name = 'SmartsheetTender' AND changes->>'via' = $1 AND changes->>'reason' = 'new party'`, [VIA])).rows[0].n as number;
  return planAllocation(rows, turn, assignees, await readOrderParties(db));
}

/** Writes the plan: each docket only if it still holds the name it was planned from. A restored name is not logged again: the log has it. */
export async function applyTenderAllocationPlan(db: Db, plan: TenderAllocationPlan, actor: string): Promise<TenderAllocationPlan> {
  if (plan.rows.length === 0) return plan;
  const done = await inTransaction(db, async () => {
    const { rows } = await db.query(
      `UPDATE "SmartsheetTender" t SET "allocatedTo" = p.new, "lastSyncedAt" = now()
         FROM json_to_recordset($1::text::json) AS p(id text, old text, new text) WHERE t.id = p.id AND t."allocatedTo" IS NOT DISTINCT FROM p.old RETURNING t.id`,
      [JSON.stringify(plan.rows.map((r) => ({ id: r.id, old: r.before.allocatedTo, new: r.after.allocatedTo })))]);
    const ids = new Set(rows.map((r) => String(r.id)));
    const log = plan.rows.filter((r) => ids.has(r.id) && r.reason !== "restored")
      .map((r) => ({ pk: r.docketNumber ?? r.id, changes: { allocatedTo: { old: r.before.allocatedTo, new: r.after.allocatedTo }, via: VIA, reason: r.reason } }));
    if (log.length)
      await db.query(`INSERT INTO audit_log (actor, action, table_name, pk, changes) SELECT $2, 'UPDATE', 'SmartsheetTender', p.pk, p.changes FROM json_to_recordset($1::text::json) AS p(pk text, changes jsonb)`, [JSON.stringify(log), actor]);
    return ids;
  });
  for (const r of plan.rows) if (!done.has(r.id)) {
    const bucket = plan.byCategory[r.category];
    bucket.skipped += 1;
    bucket[r.after.allocatedTo] -= 1;
    bucket.total -= 1;
  }
  return { ...plan, totalUpdated: done.size, rows: plan.rows.filter((r) => done.has(r.id)) };
}

/** Plan, then apply; the caller checks who may ask for it. */
export async function allocateTenders(client: PrismaClient, actor: string): Promise<TenderAllocationPlan> {
  const db = prismaDb(client, 60_000);
  return applyTenderAllocationPlan(db, await createTenderAllocationPlan(client, db), actor);
}
