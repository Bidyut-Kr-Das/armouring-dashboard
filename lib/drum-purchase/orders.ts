// Drum purchase orders (guide of 23-Dec-26): the stage of a requisition, how urgent its order is, which vendor to
// suggest, how an order is shared over requisitions, the ERP check of an order line, and the two message drafts
// (nothing is sent by the app). Pure; the reads are in orders-load.ts, received quantities in receipts.ts.
import { addDays } from "../cards/calendar.ts";
import { dmy } from "./flag-mail.ts";
import { leadDays, PLANT_NAME, type DpPlant, type DpSettings } from "./settings.ts";

export const orderNo = (id: number) => `DO-${id}`;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Closing tolerance of a quantity: 0 for counted items; for CFT items the larger of the settings' CFT and % of the quantity. */
export const tolOf = (unit: string | null | undefined, qty: number, s: Pick<DpSettings, "cftTol" | "cftTolPct">) => (/CFT/i.test(unit ?? "") ? Math.max(s.cftTol, (qty * s.cftTolPct) / 100) : 0);

export type Stage = "Cancelled" | "Closed" | "Awaiting approval" | "Part received" | "Part ordered" | "To order" | "PO raised" | "Ordered";
/**
 * `delivered`: the opening figure from the sheet. `ordered`: on orders that are not cancelled; `withPo`: the part of it
 * whose order has a PO number. `received`: receipts allocated to this requisition. `tol`: closing tolerance.
 */
export type ReqIn = { qty: number; delivered: number; status: string | null; approval: string | null; ordered: number; withPo: number; received: number; tol: number };

/** The stage of a requisition: calculated, never stored. */
export function stageOf(r: ReqIn): Stage {
  const got = r.delivered + r.received;
  const left = r.qty - got;
  const toOrder = Math.max(0, r.qty - r.delivered - r.ordered);
  if (r.approval === "CANCELLED") return "Cancelled";
  if (r.status === "CLOSED" || left <= r.tol) return "Closed";
  if (r.approval !== "APPROVED") return "Awaiting approval";
  if (r.received > 0 || (r.delivered > 0 && toOrder <= r.tol)) return "Part received";
  if (toOrder > r.tol) return r.ordered > 0 ? "Part ordered" : "To order";
  return r.withPo >= r.ordered - 1e-9 ? "PO raised" : "Ordered";
}

export const URGENCY = ["Late", "Order today", "This week", "Later", "No date"] as const;
export type Urgency = (typeof URGENCY)[number];
/** How urgent an order is, from the day it must be placed by. */
export function urgencyOf(orderBy: string | null, today: string): Urgency {
  if (!orderBy) return "No date";
  if (orderBy < today) return "Late";
  if (orderBy === today) return "Order today";
  return orderBy <= addDays(today, 7) ? "This week" : "Later";
}

export type VendorRule = { vendor: string; itemGroup: string; plant: string; priority: number; speed: string | null; leadDays: number | null; perQty: number | null; moq: number | null; moqUnit: string | null; note: string | null };
/** `lead`: delivery days for this quantity, null = not known; `defaultTime`: the master has no time, the default is used; `meets`: delivers by the needed-by date. */
export type VendorPick = { vendor: string; rule: VendorRule; lead: number | null; defaultTime: boolean; meets: boolean; rate: number | null };

/**
 * The vendors of an item at a plant, the one to suggest first (guide 5.5): the active rules of the item code, else of
 * its group; those that deliver by the needed-by date (all of them when none can: the order is late); by priority, then
 * the lowest confirmed rate.
 */
export function suggestVendors(o: { itemCode: string; kind: string; plant: DpPlant; qty: number; needBy: string | null; today: string; rules: VendorRule[]; rate: (vendor: string) => number | null; settings: DpSettings }): VendorPick[] {
  const here = o.rules.filter((r) => r.plant === o.plant);
  const own = here.filter((r) => r.itemGroup === o.itemCode);
  const picks = (own.length ? own : here.filter((r) => r.itemGroup === o.kind)).map((rule): VendorPick => {
    const lead = leadDays(o.qty, rule, o.kind, o.settings);
    return { vendor: rule.vendor, rule, lead, defaultTime: rule.leadDays === null, meets: !o.needBy || lead === null || addDays(o.today, lead) <= o.needBy, rate: o.rate(rule.vendor) };
  });
  const inTime = picks.filter((p) => p.meets);
  return (inTime.length ? inTime : picks).sort((a, b) => a.rule.priority - b.rule.priority || (a.rate ?? Infinity) - (b.rate ?? Infinity) || a.vendor.localeCompare(b.vendor));
}

/** A requisition as the order form saw it: `seen` is the quantity still to order shown to the person. */
export type OrderReq = { reqNo: number; itemCode: string; toOrder: number; needBy: string | null; tol: number };
export type OrderItem = { itemCode: string; qty: number; rate: number | null };
export type OrderLinePlan = { itemCode: string; qty: number; rate: number | null; reqs: { reqNo: number; qty: number }[]; extra: number };

/**
 * Shares an order over its requisitions (run on the locked rows, so two people cannot order one requisition twice):
 * per item, the requisitions by needed-by date, then number, each up to what it still has to order. `seen` is what the
 * form showed per requisition: a requisition that changed since is refused. More than the requisitions need is
 * allowed only with a remark (a vendor's minimum); the extra stays on the line, on no requisition.
 * Returns the lines, or a sentence saying why the order is refused.
 */
export function planOrder(reqs: OrderReq[], seen: Map<number, number>, items: OrderItem[], remark: string): OrderLinePlan[] | string {
  if (!items.length) return "Give at least one item to order.";
  for (const r of reqs) {
    const was = seen.get(r.reqNo);
    if (r.toOrder <= r.tol) return `Requisition ${r.reqNo} has nothing left to order: it was ordered meanwhile. Reload the page.`;
    if (was !== undefined && Math.abs(was - r.toOrder) > 1e-6) return `Requisition ${r.reqNo} changed since this form was opened (${r3(r.toOrder)} left to order now). Reload the page.`;
  }
  const lines: OrderLinePlan[] = [];
  for (const it of items) {
    if (!(it.qty > 0)) return "Every quantity must be more than 0.";
    if (it.rate !== null && !(it.rate >= 0)) return "A rate cannot be below 0.";
    const mine = reqs.filter((r) => r.itemCode === it.itemCode).sort((a, b) => (a.needBy ?? "9").localeCompare(b.needBy ?? "9") || a.reqNo - b.reqNo);
    let left = it.qty;
    const shares: { reqNo: number; qty: number }[] = [];
    for (const r of mine) {
      const take = Math.min(left, r.toOrder);
      if (take > 0) shares.push({ reqNo: r.reqNo, qty: r3(take) });
      left -= take;
    }
    const extra = r3(Math.max(0, left));
    if (extra > 0 && !remark.trim()) return `${extra} more than the requisitions need is ordered of ${it.itemCode}: say why in the remark (for example the vendor's minimum order).`;
    lines.push({ itemCode: it.itemCode, qty: it.qty, rate: it.rate, reqs: shares, extra });
  }
  if (!lines.some((l) => l.reqs.length)) return "The order covers no requisition.";
  return lines;
}

export type ErpCheck = "Found" | "Quantity differs" | "Item not on this PO" | "Not in ERP copy yet";
/**
 * An order line against the ERP's PO lines (the purchase history copy, joined on PO no. and item code; it runs days
 * behind, so "not yet" is a neutral note, not an error). null: the order has no PO number.
 */
export function erpCheck(poNo: string | null, itemCode: string, qty: number, tol: number, erp: { poNo: string; itemCode: string; ordered: number }[]): ErpCheck | null {
  if (!poNo) return null;
  const po = erp.filter((p) => p.poNo === poNo);
  if (!po.length) return "Not in ERP copy yet";
  const mine = po.filter((p) => p.itemCode === itemCode);
  if (!mine.length) return "Item not on this PO";
  return Math.abs(mine.reduce((a, p) => a + p.ordered, 0) - qty) <= Math.max(tol, 1e-6) ? "Found" : "Quantity differs";
}

export type OrderText = { orderNo: string; vendor: string; supplierCode: string | null; plant: DpPlant; promisedOn: string | null; lines: { itemCode: string; item: string; qty: number; unit: string; rate: number | null }[]; reqNos: number[] };
const rateOf = (rate: number | null) => (rate === null ? "rate to be confirmed" : `@ Rs ${r3(rate)}`);
const by = (o: OrderText) => `Delivery by: ${o.promisedOn ? dmy(o.promisedOn) : "to be confirmed"}`;

/** The message to the vendor, to copy (the app sends nothing). */
export const vendorMessage = (o: OrderText) =>
  ["Laser Power & Infra Limited - drum material order", `Order ref: ${o.orderNo}`, `Deliver to: ${PLANT_NAME[o.plant]}`, ...o.lines.map((l, i) => `${i + 1}. ${l.item} - ${r3(l.qty)} ${l.unit} ${rateOf(l.rate)}`), by(o), "Please confirm quantity and delivery date. The PO will follow."].join("\n");

/** The PO request to the person who raises POs in ERP, to copy. */
export const poRequest = (o: OrderText) =>
  [
    "Please raise a PO.",
    `Order ref: ${o.orderNo}`,
    `Vendor: ${o.vendor}${o.supplierCode ? ` (${o.supplierCode})` : ""}`,
    `Plant: ${PLANT_NAME[o.plant]}`,
    ...o.lines.map((l, i) => `${i + 1}. ${l.itemCode} ${l.item} - ${r3(l.qty)} ${l.unit} ${rateOf(l.rate)}`),
    by(o),
    `Requisition nos: ${o.reqNos.join(", ")}`,
    "Please enter the PO no. in Order tracker > PO awaited.",
  ].join("\n");
