// Received quantity of drum material orders (guide of 23-Dec-26, section 5.3). Two sources say that material came: the
// arrival typed by purchase or stores (dp_receipts) and the ERP GRN (dp_grn_lines). They are never added together:
//   1. an arrival matched to a GRN counts the GRN quantity;
//   2. an arrival with no GRN yet counts its own quantity, provisional;
//   3. a GRN line of the order's PO and item with no arrival entry counts by itself;
//   4. on an opening order, GRN lines dated on or before `receiptsAfter` are already in the sheet's delivered figure.
// Purchase pages count GRN plus provisional arrivals; the requirement board counts GRN only, because ERP stock rises
// only at GRN (so material leaves "open requisition" when it enters "stock"). Pure, except loadOrderState.
import { stageOf, tolOf } from "./orders.ts";

/** A line of an order that is not cancelled. `tol`: closing tolerance of its quantity. */
export type RLine = { lineId: number; orderId: number; orderedOn: string; poNo: string | null; itemCode: string; qty: number; tol: number; receiptsAfter: string | null; reqs: { reqNo: number; qty: number; needBy: string | null }[] };
/** An arrival that is not cancelled; `grn`: the key of the GRN line it is matched to. */
export type RArrival = { id: number; lineId: number; qty: number; arrivedOn: string; grn: string | null };
export type RGrn = { vrNo: string; slNo: string; day: string; itemCode: string; qty: number; poNo: string };
export const grnKey = (g: { vrNo: string; slNo: string }) => `${g.vrNo}|${g.slNo}`;

/** `grn`: by ERP GRN; `provisional`: typed arrivals no GRN covers yet; `all` = both. */
export type Received = { grn: number; provisional: number; all: number };
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const oldestFirst = (a: RLine, b: RLine) => a.orderedOn.localeCompare(b.orderedOn) || a.orderId - b.orderId || a.lineId - b.lineId;
const onLine = (g: RGrn, l: RLine) => l.poNo === g.poNo && l.itemCode === g.itemCode && !(l.receiptsAfter && g.day <= l.receiptsAfter);

/** Received per order line. Two lines of one PO and item: the oldest order is filled first; what is above them all stays on the last. */
export function receivedByLine(lines: RLine[], arrivals: RArrival[], grns: RGrn[]): Map<number, Received> {
  const byKey = new Map(grns.map((g) => [grnKey(g), g]));
  const used = new Set<string>();
  const at = new Map(lines.map((l) => [l.lineId, { matched: 0, loose: 0, typed: 0 }]));
  for (const a of arrivals) {
    const o = at.get(a.lineId);
    if (!o) continue;
    const g = a.grn ? byKey.get(a.grn) : undefined;
    if (g) {
      o.matched += g.qty;
      used.add(a.grn!);
    } else o.typed += a.qty; // also a match whose GRN line is gone from ERP
  }
  const sorted = [...lines].sort(oldestFirst);
  for (const g of grns) {
    if (used.has(grnKey(g))) continue;
    const ls = sorted.filter((l) => onLine(g, l));
    let q = g.qty;
    ls.forEach((l, i) => {
      const o = at.get(l.lineId)!;
      const take = i === ls.length - 1 ? q : Math.min(q, Math.max(0, l.qty - o.matched - o.loose));
      o.loose += take;
      q -= take;
    });
  }
  // A typed arrival and a GRN line not matched to each other are taken as the same material until a person says
  // otherwise (Receipts > To check): the larger of the two counts, never their sum.
  return new Map([...at].map(([id, o]) => [id, { grn: r3(o.matched + o.loose), provisional: r3(Math.max(0, o.typed - o.loose)), all: r3(o.matched + Math.max(o.loose, o.typed)) }]));
}

/** Received per requisition: inside a line the requisitions are filled by needed-by date, then number, each up to its share of the line. */
export function receivedByReq(lines: RLine[], byLine: Map<number, Received>): Map<number, { grn: number; all: number }> {
  const out = new Map<number, { grn: number; all: number }>();
  for (const l of lines) {
    const got = byLine.get(l.lineId);
    if (!got) continue;
    let grn = got.grn;
    let all = got.all;
    for (const r of [...l.reqs].sort((a, b) => (a.needBy ?? "9").localeCompare(b.needBy ?? "9") || a.reqNo - b.reqNo)) {
      const was = out.get(r.reqNo) ?? { grn: 0, all: 0 };
      const g = Math.min(grn, r.qty);
      const a = Math.min(all, r.qty);
      out.set(r.reqNo, { grn: r3(was.grn + g), all: r3(was.all + a) });
      grn -= g;
      all -= a;
    }
  }
  return out;
}

const free = (arrivals: RArrival[], grns: RGrn[]) => {
  const byKey = new Set(grns.map(grnKey));
  const used = new Set(arrivals.flatMap((a) => (a.grn && byKey.has(a.grn) ? [a.grn] : [])));
  return { arrivals: arrivals.filter((a) => !a.grn), grns: grns.filter((g) => !used.has(grnKey(g))) };
};

/**
 * The matches made without a person: a GRN line and a typed arrival of the same PO and item whose quantities agree
 * within the tolerance, when the arrival fits no other GRN and the GRN no other arrival. Anything else waits in To check.
 */
export function autoMatch(lines: RLine[], arrivals: RArrival[], grns: RGrn[]): { receiptId: number; vrNo: string; slNo: string }[] {
  const line = new Map(lines.map((l) => [l.lineId, l]));
  const f = free(arrivals, grns);
  const fits = (a: RArrival, g: RGrn) => {
    const l = line.get(a.lineId);
    return !!l && onLine(g, l) && Math.abs(a.qty - g.qty) <= l.tol + 1e-9;
  };
  return f.grns.flatMap((g) => {
    const as = f.arrivals.filter((a) => fits(a, g));
    return as.length === 1 && f.grns.filter((x) => fits(as[0], x)).length === 1 ? [{ receiptId: as[0].id, vrNo: g.vrNo, slNo: g.slNo }] : [];
  });
}

export type CheckReason = "Arrival without GRN" | "Quantity differs" | "GRN without order" | "Excess received";
/** One exception a person has to settle. `grns`: the GRN lines the arrival could be matched to. */
export type CheckRow = { reason: CheckReason; detail: string; lineId: number | null; receiptId: number | null; grn: RGrn | null; grns: RGrn[]; qty: number };

/**
 * What needs a person (Receipts > To check). `today`, `from`: GRN lines dated before `from` (the first order's day)
 * belong to POs older than the app and are left out. `accepted`: excess already accepted per line.
 */
export function toCheck(lines: RLine[], arrivals: RArrival[], grns: RGrn[], o: { today: string; from: string | null; accepted: Map<number, number>; waitDays?: number }): CheckRow[] {
  const line = new Map(lines.map((l) => [l.lineId, l]));
  const f = free(arrivals, grns);
  const out: CheckRow[] = [];
  const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
  for (const a of f.arrivals) {
    const l = line.get(a.lineId);
    if (!l) continue;
    const cands = f.grns.filter((g) => onLine(g, l));
    if (cands.length === 1) out.push({ reason: "Quantity differs", detail: `Arrival ${r3(a.qty)}, GRN ${cands[0].vrNo} ${r3(cands[0].qty)}`, lineId: l.lineId, receiptId: a.id, grn: cands[0], grns: cands, qty: r3(cands[0].qty - a.qty) });
    else if (cands.length > 1 || days(a.arrivedOn, o.today) > (o.waitDays ?? 2)) out.push({ reason: "Arrival without GRN", detail: cands.length ? `${cands.length} GRN lines of this PO and item fit: pick one` : `No GRN ${days(a.arrivedOn, o.today)} days after the arrival`, lineId: l.lineId, receiptId: a.id, grn: null, grns: cands, qty: a.qty });
  }
  if (o.from) for (const g of f.grns) if (g.day >= o.from && !lines.some((l) => l.poNo === g.poNo && l.itemCode === g.itemCode)) out.push({ reason: "GRN without order", detail: lines.some((l) => l.poNo === g.poNo) ? `PO ${g.poNo} is on an order, but not with this item` : `PO ${g.poNo} is on no order`, lineId: null, receiptId: null, grn: g, grns: [], qty: g.qty });
  const got = receivedByLine(lines, arrivals, grns);
  for (const l of lines) {
    const over = r3((got.get(l.lineId)?.all ?? 0) - l.qty);
    if (over > l.tol + 1e-9 && over > (o.accepted.get(l.lineId) ?? 0) + 1e-9) out.push({ reason: "Excess received", detail: `${over} above the ${r3(l.qty)} ordered`, lineId: l.lineId, receiptId: null, grn: null, grns: [], qty: over });
  }
  return out;
}

const dayOf = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/** Every order with its lines, what each line and requisition has received, and what is ordered per requisition. Server only. */
export async function loadOrderState() {
  const { dbFor } = await import("../db.ts");
  const { DP_SETTINGS, withDefaults } = await import("./settings.ts");
  const db = dbFor("kgp");
  const [orders, grnRows, items, setting] = await Promise.all([
    db.dpOrder.findMany({ include: { lines: { include: { reqs: true, receipts: true }, orderBy: { id: "asc" } } }, orderBy: { id: "asc" } }),
    db.dpGrnLine.findMany(),
    db.dpItem.findMany({ select: { code: true, name: true, unit: true, kind: true } }),
    db.setting.findUnique({ where: { key: DP_SETTINGS } }),
  ]);
  const settings = withDefaults(setting?.value);
  const item = new Map(items.map((i) => [i.code, i]));
  const reqNos = [...new Set(orders.flatMap((o) => o.lines.flatMap((l) => l.reqs.map((r) => r.reqNo))))];
  const needBy = new Map((reqNos.length ? await db.dpRequisition.findMany({ where: { reqNo: { in: reqNos } }, select: { reqNo: true, needBy: true } }) : []).map((r) => [r.reqNo, dayOf(r.needBy)]));
  const live = orders.filter((o) => o.status !== "CANCELLED");
  const lines: RLine[] = live.flatMap((o) =>
    o.lines.map((l) => ({
      lineId: l.id, orderId: o.id, orderedOn: dayOf(o.orderedOn)!, poNo: o.poNo, itemCode: l.itemCode, qty: l.qty, tol: tolOf(item.get(l.itemCode)?.unit, l.qty, settings), receiptsAfter: dayOf(o.receiptsAfter),
      reqs: l.reqs.map((r) => ({ reqNo: r.reqNo, qty: r.qty, needBy: needBy.get(r.reqNo) ?? null })),
    })),
  );
  const arrivals: RArrival[] = live.flatMap((o) => o.lines.flatMap((l) => l.receipts.filter((r) => !r.cancelledAt).map((r) => ({ id: r.id, lineId: l.id, qty: r.qty, arrivedOn: dayOf(r.arrivedOn)!, grn: r.grnVrNo && r.grnSlNo ? grnKey({ vrNo: r.grnVrNo, slNo: r.grnSlNo }) : null }))));
  const grns: RGrn[] = grnRows.map((g) => ({ vrNo: g.vrNo, slNo: g.slNo, day: dayOf(g.day)!, itemCode: g.itemCode, qty: g.qty, poNo: g.poNo }));
  const byLine = receivedByLine(lines, arrivals, grns);
  /** Per requisition: what is on orders that are not cancelled, the part whose order has a PO number, and those PO numbers. */
  const ordered = new Map<number, { ordered: number; withPo: number; poNos: string[] }>();
  for (const o of live)
    for (const l of o.lines)
      for (const r of l.reqs) {
        const was = ordered.get(r.reqNo) ?? { ordered: 0, withPo: 0, poNos: [] };
        ordered.set(r.reqNo, { ordered: r3(was.ordered + r.qty), withPo: r3(was.withPo + (o.poNo ? r.qty : 0)), poNos: o.poNo && !was.poNos.includes(o.poNo) ? [...was.poNos, o.poNo] : was.poNos });
      }
  return { orders, lines, arrivals, grns, byLine, byReq: receivedByReq(lines, byLine), ordered, item, settings };
}
export type OrderState = Awaited<ReturnType<typeof loadOrderState>>;

/** Where a requisition stands: what is ordered and received of it, and its stage. */
export function reqProgress(state: OrderState, r: { reqNo: number; qty: number; delivered: number; status: string | null; approval: string | null; itemCode: string | null }) {
  const o = state.ordered.get(r.reqNo) ?? { ordered: 0, withPo: 0, poNos: [] };
  const got = state.byReq.get(r.reqNo) ?? { grn: 0, all: 0 };
  const tol = tolOf(r.itemCode ? state.item.get(r.itemCode)?.unit : null, r.qty, state.settings);
  return { ...o, received: got.all, grnReceived: got.grn, tol, stage: stageOf({ qty: r.qty, delivered: r.delivered, status: r.status, approval: r.approval, ordered: o.ordered, withPo: o.withPo, received: got.all, tol }) };
}
