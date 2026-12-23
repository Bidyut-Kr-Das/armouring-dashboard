// Pending GRN of drum material and its escalation (MD brief, 22-Dec-26; the production-plan check comes later). A PO
// line whose GRN is still pending once its due date + 2 days is over is to be escalated to the first senior (Sanjay); once
// due date + 5 days is over without his confirmation, to the MD. The purchase person escalates and says so here, then
// records that it reached that person (who can do the same when signed in); the remark on a PO's item is typed at any
// stage (user, 22-Dec-26). Who and after how many days: the root master Masters > Escalation matrix, section
// "drum-po-delivery" (lib/escalation/matrix.ts).
// PO lines: ordered qty and due date from the Power BI Master Data sheet (purchase history). Received: the ERP GRNs of
// the item this financial year (STK_MOVEMENT_FY, GRNI), filled into the PO lines oldest due first; a GRN line kept from
// ITX_RECENT counts on the PO it names. Pure except sync / load.
import type { PrismaClient } from "../generated/prisma/client.ts";
import { apiTable } from "../cards/clone.ts";
import { STK_MOVEMENT } from "./production.ts";
import { FY_START } from "./flag-mail.ts";
import type { EscalationLevel } from "../escalation/matrix.ts";

export const PO_SHEET = { id: "1tvNGq3F4zridjgrZdk3YqIcC9WkBBk9k4MPo59rEql4", tab: "PH - PURCHASE HISTORY - ORDER NO ITEM_CODE" } as const;
/** ERP ITX_RECENT: the transaction lines of the last few days; a GRN line names its PO (ORDER_VRNO). */
export const ITX_RECENT = "oracle_itx_recent";
// shortcut: before the GRN lines were kept (22-Dec-26) GRNs are known only as totals per item from FY_START
// (STK_MOVEMENT_FY), so PO lines are taken from the same day and filled oldest due first; a PO due before that day and
// received after it (or the other way round) shifts the filling. A month earlier (tried first) left a month of POs
// with no GRN: 69 lines falsely pending. Upgrade: the year's GRN lines with their PO no. from the ERP (oracle_itx_lines).
export const PO_FROM = FY_START;
/** Drum material: the ERP group SP07, and the item list's other drum items (outer leggings SP05…, packing gutka SP03…). */
const isDrumItem = (code: string, known: ReadonlySet<string>) => /^SP07/.test(code) || known.has(code);
const NONE: ReadonlySet<string> = new Set();

export type PoLine = { poNo: string; itemCode: string; itemName: string; ordered: number; due: string };
export type PoOpen = PoLine & { received: number; pending: number };
/** A GRN line that names its PO. */
export type GrnLine = { vrNo: string; slNo: string; day: string; itemCode: string; qty: number; poNo: string };

/** The tab holds the due date as ISO text; a real date cell comes as a sheet serial number (days from 1899-12-30). */
const dayOf = (v: unknown) => (typeof v === "number" ? new Date(Date.UTC(1899, 11, 30) + v * 86_400_000).toISOString().slice(0, 10) : String(v ?? "").slice(0, 10));

/** Sheet rows (header first: ORDER NO, ITEM_CODE, ITEM_NAME, NET_ODR_QTY, DUEDATE) → drum PO lines due from PO_FROM. */
export function poLinesOf(values: unknown[][], known = NONE): PoLine[] {
  const h = (values[0] ?? []).map((x) => String(x ?? "").trim());
  const at = (name: string) => {
    const i = h.indexOf(name);
    if (i < 0) throw new Error(`Purchase history tab: column ${name} missing`);
    return i;
  };
  const [po, code, name, qty, due] = ["ORDER NO", "ITEM_CODE", "ITEM_NAME", "NET_ODR_QTY", "DUEDATE"].map(at);
  const out = new Map<string, PoLine>();
  for (const r of values.slice(1)) {
    const l = { poNo: String(r[po] ?? "").trim(), itemCode: String(r[code] ?? "").trim(), itemName: String(r[name] ?? "").trim(), ordered: Number(r[qty]) || 0, due: dayOf(r[due]) };
    if (!l.poNo || !isDrumItem(l.itemCode, known) || l.ordered <= 0 || !/^\d{4}-\d\d-\d\d$/.test(l.due) || l.due < PO_FROM) continue;
    const k = `${l.poNo}|${l.itemCode}|${l.due}`;
    const was = out.get(k);
    if (was) was.ordered += l.ordered;
    else out.set(k, l);
  }
  return [...out.values()];
}

/** STK_MOVEMENT_FY rows → drum material GRN qty per item (both plants). */
export function grnByItem(rows: Record<string, unknown>[], known = NONE): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of rows) {
    const code = String(r.ITEM_CODE ?? "").trim();
    if (String(r.TNATURE ?? "").trim() !== "GRNI" || !isDrumItem(code, known)) continue;
    out.set(code, (out.get(code) ?? 0) + (Number(r.RECD) || 0));
  }
  return out;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** ITX_RECENT rows → the drum material GRN lines that name a PO, and the first day the rows cover. */
export function grnLinesOf(rows: Record<string, unknown>[], known = NONE): { lines: GrnLine[]; from: string | null } {
  const lines: GrnLine[] = [];
  let from: string | null = null;
  for (const r of rows) {
    const day = String(r.VRDATE ?? "").slice(0, 10);
    if (/^\d{4}-\d\d-\d\d$/.test(day) && (!from || day < from)) from = day;
    const l = { vrNo: String(r.VRNO ?? "").trim(), slNo: String(r.SLNO ?? "").trim(), day, itemCode: String(r.ITEM_CODE ?? "").trim(), qty: Number(r.QTYRECD) || 0, poNo: String(r.ORDER_VRNO ?? "").trim() };
    if (String(r.TNATURE ?? "").trim() === "GRNI" && isDrumItem(l.itemCode, known) && l.vrNo && l.poNo && l.qty > 0) lines.push(l);
  }
  return { lines, from };
}

/**
 * Received per PO line. A GRN line that names its PO (`known`) counts on that PO's line of the item, or on none when
 * the PO is not in the list (the purchase history runs days behind). The rest of the item's GRN qty, known only as a
 * total, is filled into its lines oldest due first. What is left of a line is pending.
 */
export function fillReceived(lines: PoLine[], grn: Map<string, number>, known: Pick<GrnLine, "poNo" | "itemCode" | "qty">[] = []): PoOpen[] {
  const sorted = [...lines].sort((a, b) => a.due.localeCompare(b.due) || a.poNo.localeCompare(b.poNo));
  const left = new Map(grn);
  const own = new Map<PoLine, number>();
  for (const g of known) {
    left.set(g.itemCode, (left.get(g.itemCode) ?? 0) - g.qty);
    let q = g.qty;
    for (const l of sorted) {
      if (q <= 0) break;
      if (l.poNo !== g.poNo || l.itemCode !== g.itemCode) continue;
      const take = Math.min(q, l.ordered - (own.get(l) ?? 0));
      own.set(l, (own.get(l) ?? 0) + take);
      q -= take;
    }
  }
  return sorted.map((l) => {
    const mine = own.get(l) ?? 0;
    const more = Math.min(l.ordered - mine, Math.max(0, left.get(l.itemCode) ?? 0));
    left.set(l.itemCode, (left.get(l.itemCode) ?? 0) - more);
    return { ...l, received: r3(mine + more), pending: r3(l.ordered - mine - more) };
  });
}

export const lineKey = (p: { poNo: string; itemCode: string; due: string }) => `${p.poNo}|${p.itemCode}|${p.due}`;
/** A remark belongs to the PO's item, whatever its due date. */
export const remarkKey = (p: { poNo: string; itemCode: string }) => `${p.poNo}|${p.itemCode}`;

/** One level's record on a PO line: who said they escalated it, and who recorded that it reached that person. */
export type EscRecord = { level: number; escalatedTo: string; escalatedBy: string; escalatedAt: string; confirmedBy: string | null; confirmedAt: string | null; /** What was sent to that person, in words. */ notice?: string | null };
export type PoStatus = "To escalate" | "Escalated, not confirmed" | "Confirmed" | "Overdue" | "Not due" | "Received";
/** `level`: 1 = the section's first level in the escalation matrix; null while the line is at no level. */
export type PoState = { status: PoStatus; daysOverdue: number; level: number | null; to: string | null; record: EscRecord | null };

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** The India day of a stored time. */
const istDay = (at: string) => new Date(Date.parse(at) + 5.5 * 3_600_000).toISOString().slice(0, 10);

/**
 * Where a PO line stands on `today`. The first level falls due once the due date + its afterDays is over (due 15-Dec,
 * 2 days: from 18-Dec). A later level is never the first step (user, 22-Dec-26): it falls due only after the level
 * before it was raised and has not confirmed, once the due date + its own afterDays is over and the days between the
 * two levels (5 − 2 = 3) have passed since that raising, so a line raised late still gives that person their days.
 * The line stands at the highest level that is due or already raised. GRN done: nowhere, whatever was raised.
 */
export function poState(p: Pick<PoOpen, "due" | "pending">, today: string, levels: EscalationLevel[], records: EscRecord[]): PoState {
  if (p.pending <= 0) return { status: "Received", daysOverdue: 0, level: null, to: null, record: null };
  const over = days(p.due, today);
  const rec = (n: number) => records.find((r) => r.level === n) ?? null;
  for (let n = levels.length; n >= 1; n--) {
    const r = rec(n);
    const before = n > 1 ? rec(n - 1) : null;
    const due =
      over > levels[n - 1].afterDays &&
      (n === 1 || (!!before && !levels.slice(0, n - 1).some((_, i) => rec(i + 1)?.confirmedAt) && days(istDay(before.escalatedAt), today) >= levels[n - 1].afterDays - levels[n - 2].afterDays));
    if (!r && !due) continue;
    return { status: !r ? "To escalate" : r.confirmedAt ? "Confirmed" : "Escalated, not confirmed", daysOverdue: over, level: n, to: r?.escalatedTo ?? levels[n - 1].to, record: r };
  }
  return { status: over > 0 ? "Overdue" : "Not due", daysOverdue: Math.max(0, over), level: null, to: null, record: null };
}

/** Reads the purchase history tab and the ERP GRNs, and replaces the drum PO lines. */
export async function syncDrumPos(db: Pick<PrismaClient, "dpPoLine" | "dpGrnLine" | "dpItem" | "$transaction">, base: string, now = new Date()) {
  const { batchGet } = await import("../sheets/client.ts");
  const [[values], moves, recent, items] = await Promise.all([batchGet(PO_SHEET.id, [`'${PO_SHEET.tab}'!A:E`]), apiTable(base, STK_MOVEMENT), apiTable(base, ITX_RECENT), db.dpItem.findMany({ where: { kind: { not: "other" } }, select: { code: true } })]);
  const known = new Set(items.map((i) => i.code));
  const grn = grnLinesOf(recent, known);
  const date = (d: string) => new Date(`${d}T00:00:00Z`);
  return db.$transaction(
    async (tx) => {
      // The days ITX_RECENT covers are replaced (a GRN changed or cancelled in those days); earlier days are kept.
      if (grn.from) await tx.dpGrnLine.deleteMany({ where: { day: { gte: date(grn.from) } } });
      await tx.dpGrnLine.createMany({ data: grn.lines.map((g) => ({ ...g, day: date(g.day) })), skipDuplicates: true });
      const open = fillReceived(poLinesOf(values ?? [], known), grnByItem(moves, known), await tx.dpGrnLine.findMany());
      await tx.dpPoLine.deleteMany({});
      await tx.dpPoLine.createMany({ data: open.map((p) => ({ ...p, due: date(p.due), asOf: now })) });
      return { poLines: open.length, pending: open.filter((p) => p.pending > 0).length, latestDue: open.map((p) => p.due).sort().at(-1) ?? null, grnLinesWithPo: grn.lines.length, grnLinesFrom: grn.from };
    },
    { timeout: 120_000, maxWait: 20_000 },
  );
}

/** The stored drum PO lines. */
export async function loadPoLines(): Promise<PoOpen[]> {
  const { dbFor } = await import("../db.ts");
  const po = await dbFor("kgp").dpPoLine.findMany();
  return po.map((p) => ({ poNo: p.poNo, itemCode: p.itemCode, itemName: p.itemName, ordered: p.ordered, due: p.due.toISOString().slice(0, 10), received: p.received, pending: p.pending }));
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);

/** Every stored PO line with where it stands today, late lines that need a step first. */
export async function loadPoStates(today?: string) {
  const { dbFor } = await import("../db.ts");
  const { levelsOf, loadMatrix } = await import("../escalation/matrix.ts");
  const { plantToday } = await import("../club/load.ts");
  const db = dbFor("kgp");
  const [matrix, pos, recs, notes, asOf] = await Promise.all([loadMatrix(), loadPoLines(), db.dpPoEscalation.findMany(), db.dpPoRemark.findMany(), db.dpPoLine.findFirst({ select: { asOf: true } })]);
  const levels = levelsOf(matrix, "drum-po-delivery");
  const remark = new Map(notes.map((n) => [remarkKey(n), n.remark]));
  const byLine = Map.groupBy(recs, (r) => lineKey({ poNo: r.poNo, itemCode: r.itemCode, due: r.due.toISOString().slice(0, 10) }));
  const day = today ?? plantToday();
  const lines = pos.map((p) => {
    const records = (byLine.get(lineKey(p)) ?? []).map((r): EscRecord => ({ level: r.level, escalatedTo: r.escalatedTo, escalatedBy: r.escalatedBy, escalatedAt: r.escalatedAt.toISOString(), confirmedBy: r.confirmedBy, confirmedAt: iso(r.confirmedAt), notice: r.notice }));
    return { ...p, ...poState(p, day, levels, records), remark: remark.get(remarkKey(p)) ?? null };
  });
  const rank = (st: PoStatus) => ["To escalate", "Escalated, not confirmed", "Confirmed", "Overdue", "Not due", "Received"].indexOf(st);
  lines.sort((a, b) => rank(a.status) - rank(b.status) || b.daysOverdue - a.daysOverdue || a.due.localeCompare(b.due) || a.poNo.localeCompare(b.poNo));
  return { lines, levels, today: day, asOf: iso(asOf?.asOf ?? null) };
}
