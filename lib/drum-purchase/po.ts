// Pending GRN of drum material and its escalation (user 22-Dec-26). A production order (Card 3 drum need) is fed by the
// flanges in stock, then by the pending PO lines of that flange, earliest due first. A line fed by a PO is escalated when
//   PO due date + graceDays  >  drum ready-by date − escalateBeforeDays      (settings: 2 and 5 days)
// PO lines: ordered qty and due date from the Power BI Master Data sheet (purchase history). Received: the ERP GRNs of
// the item this financial year (STK_MOVEMENT_FY, GRNI), filled into the PO lines oldest due first. Pure except sync / load.
import type { PrismaClient } from "../generated/prisma/client.ts";
import { addDays } from "../cards/calendar.ts";
import { apiTable } from "../cards/clone.ts";
import { STK_MOVEMENT } from "./production.ts";
import { FY_START } from "./flag-mail.ts";
import type { NeedLine } from "./netting.ts";
import type { DpPlant, DpSettings } from "./settings.ts";

export const PO_SHEET = { id: "1tvNGq3F4zridjgrZdk3YqIcC9WkBBk9k4MPo59rEql4", tab: "PH - PURCHASE HISTORY - ORDER NO ITEM_CODE" } as const;
// shortcut: GRNs are counted from FY_START, so PO lines are taken from a month earlier (a March PO received in April);
// an older PO still open would take GRNs meant for newer ones. Upgrade: GRN lines with their PO no. from the ERP.
export const PO_FROM = addDays(FY_START, -31);
const isDrumItem = (code: string) => /^SP07/.test(code);

export type PoLine = { poNo: string; itemCode: string; itemName: string; ordered: number; due: string };
export type PoOpen = PoLine & { received: number; pending: number };

/** The tab holds the due date as ISO text; a real date cell comes as a sheet serial number (days from 1899-12-30). */
const dayOf = (v: unknown) => (typeof v === "number" ? new Date(Date.UTC(1899, 11, 30) + v * 86_400_000).toISOString().slice(0, 10) : String(v ?? "").slice(0, 10));

/** Sheet rows (header first: ORDER NO, ITEM_CODE, ITEM_NAME, NET_ODR_QTY, DUEDATE) → drum PO lines due from PO_FROM. */
export function poLinesOf(values: unknown[][]): PoLine[] {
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
    if (!l.poNo || !isDrumItem(l.itemCode) || l.ordered <= 0 || !/^\d{4}-\d\d-\d\d$/.test(l.due) || l.due < PO_FROM) continue;
    const k = `${l.poNo}|${l.itemCode}|${l.due}`;
    const was = out.get(k);
    if (was) was.ordered += l.ordered;
    else out.set(k, l);
  }
  return [...out.values()];
}

/** STK_MOVEMENT_FY rows → drum material GRN qty per item (both plants). */
export function grnByItem(rows: Record<string, unknown>[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of rows) {
    const code = String(r.ITEM_CODE ?? "").trim();
    if (String(r.TNATURE ?? "").trim() !== "GRNI" || !isDrumItem(code)) continue;
    out.set(code, (out.get(code) ?? 0) + (Number(r.RECD) || 0));
  }
  return out;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Received per PO line: the item's GRN qty filled into its lines oldest due first; the rest is pending. */
export function fillReceived(lines: PoLine[], grn: Map<string, number>): PoOpen[] {
  const left = new Map(grn);
  return [...lines]
    .sort((a, b) => a.due.localeCompare(b.due) || a.poNo.localeCompare(b.poNo))
    .map((l) => {
      const received = Math.min(l.ordered, left.get(l.itemCode) ?? 0);
      left.set(l.itemCode, (left.get(l.itemCode) ?? 0) - received);
      return { ...l, received: r3(received), pending: r3(l.ordered - received) };
    });
}

export type EscStatus = "Escalate" | "On time" | "No PO" | "No ready-by date";
export type EscRow = {
  plant: DpPlant; prodOrder: string; flange: string; readyBy: string | null; flanges: number; fromStock: number; fromPo: number;
  poNos: string; due: string | null; grnBy: string | null; latestAllowed: string | null; daysLate: number | null; status: EscStatus;
};

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/**
 * Per production order line and flange: stock of its plant first (earliest ready-by first), then the pending PO lines
 * of the flange (both plants' lines in ready-by order, earliest due first). Lines covered by stock alone are left out.
 */
export function escalations(lines: NeedLine[], stock: Map<string, number>, pos: PoOpen[], s: Pick<DpSettings, "graceDays" | "escalateBeforeDays">): EscRow[] {
  const byReady = (a: { readyBy: string | null }, b: { readyBy: string | null }) => (a.readyBy ?? "9").localeCompare(b.readyBy ?? "9");
  const out: EscRow[] = [];
  for (const flange of new Set(lines.map((l) => l.flange))) {
    const rest: { l: NeedLine; need: number; fromStock: number }[] = [];
    for (const plant of ["kgp", "dhulagori"] as const) {
      // shortcut: no transfer between plants here (the board proposes those); a PO serves either plant.
      let left = Math.max(0, stock.get(`${plant}|${flange}`) ?? 0);
      for (const l of lines.filter((x) => x.flange === flange && x.plant === plant).sort(byReady)) {
        const need = l.drums * l.perDrum;
        const fromStock = Math.min(need, left);
        left -= fromStock;
        if (need - fromStock > 0) rest.push({ l, need, fromStock });
      }
    }
    const supply = pos.filter((p) => p.itemCode === flange && p.pending > 0).sort((a, b) => a.due.localeCompare(b.due)).map((p) => ({ ...p, left: p.pending }));
    for (const { l, need, fromStock } of rest.sort((a, b) => byReady(a.l, b.l))) {
      let want = need - fromStock;
      const used: typeof supply = [];
      for (const p of supply) {
        if (want <= 0) break;
        const take = Math.min(want, p.left);
        if (take <= 0) continue;
        p.left -= take;
        want -= take;
        used.push(p);
      }
      const due = used.length ? used[used.length - 1].due : null;
      const grnBy = due ? addDays(due, s.graceDays) : null;
      const latestAllowed = l.readyBy ? addDays(l.readyBy, -s.escalateBeforeDays) : null;
      const daysLate = grnBy && latestAllowed ? days(latestAllowed, grnBy) : null;
      const status: EscStatus = want > 0 ? "No PO" : !latestAllowed ? "No ready-by date" : daysLate! > 0 ? "Escalate" : "On time";
      out.push({
        plant: l.plant, prodOrder: l.ref, flange, readyBy: l.readyBy, flanges: r3(need), fromStock: r3(fromStock), fromPo: r3(need - fromStock - Math.max(0, want)),
        poNos: [...new Set(used.map((p) => p.poNo))].join(", "), due, grnBy, latestAllowed, daysLate, status,
      });
    }
  }
  const rank = (r: EscRow) => ["Escalate", "No PO", "No ready-by date", "On time"].indexOf(r.status);
  return out.sort((a, b) => rank(a) - rank(b) || (b.daysLate ?? 0) - (a.daysLate ?? 0) || byReady(a, b));
}

/** Reads the purchase history tab and the ERP GRNs, and replaces the drum PO lines. */
export async function syncDrumPos(db: Pick<PrismaClient, "dpPoLine" | "$transaction">, base: string, now = new Date()) {
  const { batchGet } = await import("../sheets/client.ts");
  const [[values], moves] = await Promise.all([batchGet(PO_SHEET.id, [`'${PO_SHEET.tab}'!A:E`]), apiTable(base, STK_MOVEMENT)]);
  const open = fillReceived(poLinesOf(values ?? []), grnByItem(moves));
  await db.$transaction(
    async (tx) => {
      await tx.dpPoLine.deleteMany({});
      await tx.dpPoLine.createMany({ data: open.map((p) => ({ ...p, due: new Date(`${p.due}T00:00:00Z`), asOf: now })) });
    },
    { timeout: 120_000, maxWait: 20_000 },
  );
  return { poLines: open.length, pending: open.filter((p) => p.pending > 0).length, latestDue: open.map((p) => p.due).sort().at(-1) ?? null };
}

/** The stored drum PO lines. */
export async function loadPoLines(): Promise<PoOpen[]> {
  const { dbFor } = await import("../db.ts");
  const po = await dbFor("kgp").dpPoLine.findMany();
  return po.map((p) => ({ poNo: p.poNo, itemCode: p.itemCode, itemName: p.itemName, ordered: p.ordered, due: p.due.toISOString().slice(0, 10), received: p.received, pending: p.pending }));
}

/** Escalation rows of one plant and the PO lines, from the stored PO lines, the latest cards and the ERP stock. */
export async function loadGrnPending(plant: DpPlant) {
  const { dbFor } = await import("../db.ts");
  const { cardNeed, dpSettings } = await import("./data.ts");
  const db = dbFor("kgp");
  const [settings, items, bom, stock, pos, asOf] = await Promise.all([dpSettings(), db.dpItem.findMany(), db.dpDrumBom.findMany(), db.dpStock.findMany({ where: { source: "erp" } }), loadPoLines(), db.dpPoLine.findFirst({ select: { asOf: true } })]);
  const need = await cardNeed(items, bom);
  const rows = escalations(need.lines, new Map(stock.map((x) => [`${x.plant}|${x.itemCode}`, x.qty])), pos, settings).filter((r) => r.plant === plant);
  return { rows, pos, names: new Map(items.map((i) => [i.code, i.name])), settings, asOf: asOf?.asOf.toISOString() ?? null };
}
