// Drum purchase orders: the reads of Purchase > Packing material > Drum (guide of 23-Dec-26: Orders to place, Order
// tracker, Receipts). Both plants. Server only; the rules are in orders.ts and receipts.ts.
import { addDays } from "../cards/calendar.ts";
import { plantToday } from "../club/load.ts";
import { dbFor } from "../db.ts";
import { loadBoards } from "./data.ts";
import { erpCheck, orderNo, suggestVendors, tolOf, urgencyOf, URGENCY, type VendorRule } from "./orders.ts";
import { grnKey, loadOrderState, toCheck } from "./receipts.ts";
import { DP_PLANTS, leadDays, type DpPlant } from "./settings.ts";

const db = () => dbFor("kgp");
const dayOf = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** The last rate known per vendor, item and plant: the latest order's, else the master's confirmed rate. */
export type RateRow = { vendor: string; itemCode: string; plant: string; rate: number; from: "order" | "master" };
export type VendorInfo = { name: string; supplierCode: string | null; phone: string | null; rules: VendorRule[] };
/** An approved requisition with quantity still to order. `itemCode` null: its item is not matched, so it cannot be ordered yet. */
export type ToOrderRow = {
  reqNo: number; requester: string; plant: DpPlant; item: string; itemCode: string | null; kind: string; unit: string; qty: number; ordered: number; toOrder: number; tol: number;
  needBy: string | null; orderBy: string | null; urgency: (typeof URGENCY)[number]; vendor: string | null; vendorNote: string | null; lastRate: number | null;
};

async function rates(): Promise<RateRow[]> {
  const [lines, master] = await Promise.all([
    db().dpOrderLine.findMany({ where: { rate: { not: null }, order: { status: { not: "CANCELLED" } } }, select: { itemCode: true, rate: true, order: { select: { vendor: true, plant: true } } }, orderBy: { id: "desc" } }),
    db().dpVendorRate.findMany({ where: { confirmedBy: { not: null } }, orderBy: [{ asOf: "desc" }, { id: "desc" }] }),
  ]);
  const out = new Map<string, RateRow>();
  const put = (r: RateRow) => out.has(`${r.vendor}|${r.itemCode}|${r.plant}`) || out.set(`${r.vendor}|${r.itemCode}|${r.plant}`, r);
  for (const l of lines) put({ vendor: l.order.vendor, itemCode: l.itemCode, plant: l.order.plant, rate: l.rate!, from: "order" }); // latest first
  for (const m of master) put({ vendor: m.vendor, itemCode: m.itemCode, plant: m.plant, rate: m.rate, from: "master" });
  return [...out.values()];
}

/** Nilanjana's daily list: approved requisitions with quantity not yet ordered, both plants, most urgent first; and the vendors to order from. */
export async function loadToOrder(today = plantToday()): Promise<{ rows: ToOrderRow[]; vendors: VendorInfo[]; rates: RateRow[] }> {
  const [state, reqs, vendors, rules, rateRows, boards] = await Promise.all([
    loadOrderState(),
    db().dpRequisition.findMany({ where: { approval: "APPROVED", OR: [{ status: null }, { status: "PENDING" }] }, orderBy: { reqNo: "asc" } }),
    db().dpVendor.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    db().dpVendorRule.findMany({ where: { active: true }, orderBy: [{ priority: "asc" }, { vendor: "asc" }] }),
    rates(),
    Promise.all(DP_PLANTS.map((p) => loadBoards(p, today))),
  ]);
  const { settings, item } = state;
  const boardNeedBy = new Map(boards.flat().flatMap((b) => b.rows.map((r) => [`${b.plant}|${r.code}`, r.needBy] as const)));
  const rows: ToOrderRow[] = [];
  for (const r of reqs) {
    const it = r.itemCode ? item.get(r.itemCode) : undefined;
    const unit = it?.unit ?? "NO";
    const tol = tolOf(unit, r.qty, settings);
    const ordered = state.ordered.get(r.reqNo)?.ordered ?? 0;
    const toOrder = r3(r.qty - r.delivered - ordered);
    if (toOrder <= tol) continue;
    const plant = r.plant as DpPlant;
    const kind = it?.kind ?? "other";
    const needBy = dayOf(r.needBy) ?? (r.itemCode ? (boardNeedBy.get(`${plant}|${r.itemCode}`) ?? null) : null);
    const rateOf = (vendor: string) => rateRows.find((x) => x.vendor === vendor && x.itemCode === r.itemCode && x.plant === plant)?.rate ?? null;
    const picks = r.itemCode ? suggestVendors({ itemCode: r.itemCode, kind, plant, qty: toOrder, needBy, today, rules, rate: rateOf, settings }) : [];
    const lead = picks[0] ? picks[0].lead : leadDays(toOrder, null, kind, settings);
    const orderBy = needBy && lead !== null ? addDays(needBy, -lead) : null;
    // Delivery days not known: the order cannot be later than the day the material is needed.
    const urgency = urgencyOf(orderBy ?? needBy, today);
    const itemRates = rateRows.filter((x) => x.itemCode === r.itemCode && x.plant === plant);
    rows.push({
      reqNo: r.reqNo, requester: r.requester, plant, item: it?.name ?? r.itemText, itemCode: r.itemCode, kind, unit, qty: r.qty, ordered, toOrder, tol, needBy, orderBy, urgency,
      vendor: picks[0]?.vendor ?? null, vendorNote: !r.itemCode ? "Item not matched" : !picks[0] ? "No vendor in the master" : picks[0].defaultTime ? (lead === null ? "delivery days not known" : "default time") : null,
      lastRate: (itemRates.find((x) => x.from === "order") ?? itemRates.find((x) => x.vendor === picks[0]?.vendor) ?? itemRates.sort((a, b) => a.rate - b.rate)[0])?.rate ?? null,
    });
  }
  const rank = (u: string) => URGENCY.indexOf(u as (typeof URGENCY)[number]);
  rows.sort((a, b) => ((a.orderBy ?? a.needBy) ? 0 : 1) - ((b.orderBy ?? b.needBy) ? 0 : 1) || (a.orderBy ?? a.needBy ?? "").localeCompare(b.orderBy ?? b.needBy ?? "") || rank(a.urgency) - rank(b.urgency) || a.reqNo - b.reqNo);
  const ruleOf = (v: string) => rules.filter((x) => x.vendor === v).map((x): VendorRule => ({ vendor: x.vendor, itemGroup: x.itemGroup, plant: x.plant, priority: x.priority, speed: x.speed, leadDays: x.leadDays, perQty: x.perQty, moq: x.moq, moqUnit: x.moqUnit, note: x.note }));
  return { rows, vendors: vendors.map((v) => ({ name: v.name, supplierCode: v.supplierCode, phone: v.phone, rules: ruleOf(v.name) })), rates: rateRows };
}

export type OrderLineStatus = "PO awaited" | "Open" | "Received" | "Cancelled";
/** One order line per row (the Excel "drums" file): what is ordered, its PO, what has come, and the ERP check. */
export async function loadOrderLines(today = plantToday()) {
  const [state, erp] = await Promise.all([loadOrderState(), db().dpPoLine.findMany({ select: { poNo: true, itemCode: true, ordered: true } })]);
  return state.orders.flatMap((o) =>
    o.lines.map((l) => {
      const it = state.item.get(l.itemCode);
      const tol = tolOf(it?.unit, l.qty, state.settings);
      const got = state.byLine.get(l.id) ?? { grn: 0, provisional: 0, all: 0 };
      const balance = r3(Math.max(0, l.qty - got.all));
      const promised = dayOf(o.promisedOn);
      const status: OrderLineStatus = o.status === "CANCELLED" ? "Cancelled" : !o.poNo ? "PO awaited" : balance > tol ? "Open" : "Received";
      return {
        lineId: l.id, orderId: o.id, orderNo: orderNo(o.id), orderedOn: dayOf(o.orderedOn)!, vendor: o.vendor, plant: o.plant as DpPlant, item: it?.name ?? l.itemCode, itemCode: l.itemCode, unit: it?.unit ?? "NO",
        reqNos: l.reqs.map((r) => r.reqNo).sort((a, b) => a - b), ordered: l.qty, rate: l.rate, value: l.rate === null ? null : Math.round(l.qty * l.rate), poNo: o.poNo, promised, received: got.all, provisional: got.provisional, balance,
        daysLate: status !== "Cancelled" && balance > tol && promised && today > promised ? days(promised, today) : null, remark: o.remark, cancelReason: o.cancelReason, source: o.source, status,
        erp: o.status === "CANCELLED" ? null : erpCheck(o.poNo, l.itemCode, l.qty, tol, erp),
      };
    }),
  );
}
export type OrderLineRow = Awaited<ReturnType<typeof loadOrderLines>>[number];

/** Arrivals typed in, newest first, each with the GRN line it is matched to. */
export async function loadReceipts() {
  const state = await loadOrderState();
  const grn = new Map(state.grns.map((g) => [grnKey(g), g]));
  return state.orders
    .flatMap((o) =>
      o.lines.flatMap((l) =>
        l.receipts.map((r) => {
          const g = r.grnVrNo && r.grnSlNo ? grn.get(grnKey({ vrNo: r.grnVrNo, slNo: r.grnSlNo })) : undefined;
          return {
            id: r.id, arrivedOn: dayOf(r.arrivedOn)!, qty: r.qty, invoiceNo: r.invoiceNo, hasPhoto: !!r.photoPath, note: r.note, enteredBy: r.createdBy, cancelled: !!r.cancelledAt, orderNo: orderNo(o.id), vendor: o.vendor, poNo: o.poNo, plant: o.plant as DpPlant,
            item: state.item.get(l.itemCode)?.name ?? l.itemCode, itemCode: l.itemCode, grnNo: r.grnVrNo, grnDay: g?.day ?? null, grnQty: g?.qty ?? null, difference: g ? r3(g.qty - r.qty) : null,
          };
        }),
      ),
    )
    .sort((a, b) => b.arrivedOn.localeCompare(a.arrivedOn) || b.id - a.id);
}

/** What needs a person on Receipts > To check, with the order line each row is about. */
export async function loadToCheck(today = plantToday()) {
  const [state, accepts] = await Promise.all([loadOrderState(), db().dpChange.findMany({ where: { tbl: "order_line", field: "excess accepted" }, select: { key: true, newValue: true } })]);
  const accepted = new Map<number, number>();
  for (const a of accepts) accepted.set(Number(a.key), Math.max(accepted.get(Number(a.key)) ?? 0, Number.parseFloat(a.newValue ?? "") || 0));
  const from = state.orders.map((o) => dayOf(o.orderedOn)!).sort()[0] ?? null;
  const line = new Map(state.orders.flatMap((o) => o.lines.map((l) => [l.id, { o, l }] as const)));
  return toCheck(state.lines, state.arrivals, state.grns, { today, from, accepted }).map((c) => {
    const at = c.lineId ? line.get(c.lineId) : undefined;
    const code = at?.l.itemCode ?? c.grn?.itemCode ?? "";
    return { ...c, orderNo: at ? orderNo(at.o.id) : null, vendor: at?.o.vendor ?? null, poNo: at?.o.poNo ?? c.grn?.poNo ?? null, plant: (at?.o.plant as DpPlant | undefined) ?? null, item: state.item.get(code)?.name ?? code, itemCode: code };
  });
}

/** The order lines an arrival can be entered on, or a GRN linked to: open orders, newest first. */
export async function loadOpenLines() {
  return (await loadOrderLines()).filter((l) => l.status === "PO awaited" || l.status === "Open").sort((a, b) => b.orderId - a.orderId);
}
