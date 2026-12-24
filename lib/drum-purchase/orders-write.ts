// Drum purchase orders: every write (guide of 23-Dec-26, section 7.3). Each function takes who does it (`by`), checks the
// request again on the server, logs to dp_changes with the old and the new value, and returns null or a plain sentence
// saying why it was refused. The server actions add the sign-in and access check. Server only.
import { plantToday } from "../club/load.ts";
import { dbFor } from "../db.ts";
import { boardRow, loadBoards, nextReqNo } from "./data.ts";
import { orderNo, planOrder, poRequest, tolOf, vendorMessage, type OrderReq } from "./orders.ts";
import { autoMatch, loadOrderState } from "./receipts.ts";
import { DP_SETTINGS, TO_FILL, withDefaults, type DpPlant } from "./settings.ts";

const db = () => dbFor("kgp");
const date = (d: string) => new Date(`${d}T00:00:00Z`);
const isDay = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d\d-\d\d$/.test(d) && !Number.isNaN(Date.parse(d));
const dayOf = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const text = (v: unknown, max = 500) => String(v ?? "").trim().slice(0, max);
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const log = (by: string, tbl: string, key: string | number, field: string, oldValue: unknown, newValue: unknown) =>
  db().dpChange.create({ data: { by, tbl, key: String(key), field, oldValue: oldValue == null ? null : String(oldValue), newValue: newValue == null ? null : String(newValue) } });
const TX = { timeout: 30_000, maxWait: 10_000 } as const;

export type RaiseForm = { plant: string; itemCode: string; qty: number; needBy: string; mcNo: string; reason: string };

/** A requisition raised by hand (the factory), with a reason; it waits for approval like a system indent. */
export async function raiseRequisition(by: { email: string; name: string }, f: RaiseForm, today = plantToday()): Promise<string | null> {
  const plant: DpPlant | null = f.plant === "kgp" || f.plant === "dhulagori" ? f.plant : null;
  const qty = Number(f.qty);
  const reason = text(f.reason);
  if (!plant) return "The plant is not known.";
  if (!(Number.isFinite(qty) && qty > 0)) return "The quantity must be more than 0.";
  if (!isDay(f.needBy) || f.needBy < today) return "Needed by must be today or later.";
  if (!reason) return "Give the reason for this requisition.";
  const item = await db().dpItem.findUnique({ where: { code: text(f.itemCode, 40) } });
  if (!item || item.kind === "other") return "Pick the item from the list.";
  // What the plan still has to arrange of this item, so the approver sees plan-backed or extra.
  const still = boardRow(await loadBoards(plant, today), item.code)?.purchase ?? 0;
  const reqNo = await db().$transaction(async (tx) => {
    const no = await nextReqNo(tx);
    await tx.dpRequisition.create({ data: { reqNo: no, date: date(today), requester: by.name.toUpperCase(), plant, itemText: item.name, itemCode: item.code, mcNo: text(f.mcNo, 60) || null, qty, needBy: date(f.needBy), reason, planBacked: qty <= still + 1e-9, source: "app", createdBy: by.email } });
    return no;
  }, TX);
  await log(by.email, "requisition", reqNo, "raised", null, `${qty} ${item.unit} × ${item.name}, needed by ${f.needBy} – ${reason}`);
  return null;
}

export type OrderForm = { plant: string; vendor: string; promisedOn: string; remark: string; reqs: { reqNo: number; seen: number }[]; items: { itemCode: string; qty: number; rate: number | null }[] };
export type Placed = { error: string } | { orderId: number; orderNo: string; vendorMessage: string; poRequest: string };

/**
 * Places an order with one vendor for one plant. One transaction: the requisitions' rows are locked, what each still
 * has to order is worked out again, and only then is the order written, so two people cannot order one requisition twice.
 */
export async function placeOrder(by: string, f: OrderForm, today = plantToday()): Promise<Placed> {
  const plant: DpPlant | null = f.plant === "kgp" || f.plant === "dhulagori" ? f.plant : null;
  const reqNos = [...new Set((f.reqs ?? []).map((r) => Number(r.reqNo)).filter(Number.isInteger))];
  const items = (f.items ?? []).map((i) => ({ itemCode: text(i.itemCode, 40), qty: Number(i.qty), rate: i.rate === null || String(i.rate) === "" ? null : Number(i.rate) }));
  const remark = text(f.remark);
  if (!plant) return { error: "The plant is not known." };
  if (!reqNos.length) return { error: "Tick at least one requisition." };
  if (new Set(items.map((i) => i.itemCode)).size !== items.length) return { error: "An item is on the order twice." };
  if (items.some((i) => !Number.isFinite(i.qty) || (i.rate !== null && !Number.isFinite(i.rate)))) return { error: "Quantities and rates must be numbers." };
  if (f.promisedOn && (!isDay(f.promisedOn) || f.promisedOn < today)) return { error: "The promised date cannot be before today." };
  const vendor = await db().dpVendor.findUnique({ where: { name: text(f.vendor, 120) } });
  if (!vendor || !vendor.active) return { error: "Pick a vendor from the master." };
  const seen = new Map((f.reqs ?? []).map((r) => [Number(r.reqNo), Number(r.seen)]));
  const done = await db().$transaction(async (tx) => {
    await tx.$queryRaw`SELECT req_no FROM dp_requisitions WHERE req_no = ANY(${reqNos}::int[]) ORDER BY req_no FOR UPDATE`;
    const [reqs, shares, setting] = await Promise.all([
      tx.dpRequisition.findMany({ where: { reqNo: { in: reqNos } } }),
      tx.dpOrderReq.findMany({ where: { reqNo: { in: reqNos }, line: { order: { status: { not: "CANCELLED" } } } } }),
      tx.setting.findUnique({ where: { key: DP_SETTINGS } }),
    ]);
    if (reqs.length !== reqNos.length) return "A requisition is no longer there. Reload the page.";
    const bad = reqs.find((r) => r.approval !== "APPROVED" || r.status === "CLOSED" || r.plant !== plant || !r.itemCode);
    if (bad) return `Requisition ${bad.reqNo} cannot be ordered: it is ${bad.approval !== "APPROVED" ? "not approved" : bad.status === "CLOSED" ? "closed" : bad.plant !== plant ? "of the other plant" : "not matched to an item"}.`;
    const codes = [...new Set([...items.map((i) => i.itemCode), ...reqs.map((r) => r.itemCode!)])];
    const item = new Map((await tx.dpItem.findMany({ where: { code: { in: codes } } })).map((i) => [i.code, i]));
    const missing = items.find((i) => !item.has(i.itemCode));
    if (missing) return `Item ${missing.itemCode} is not in the item list.`;
    const settings = withDefaults(setting?.value);
    const open: OrderReq[] = reqs.map((r) => ({ reqNo: r.reqNo, itemCode: r.itemCode!, toOrder: r3(r.qty - r.delivered - shares.filter((s) => s.reqNo === r.reqNo).reduce((a, s) => a + s.qty, 0)), needBy: dayOf(r.needBy), tol: tolOf(item.get(r.itemCode!)?.unit, r.qty, settings) }));
    const lines = planOrder(open, seen, items, remark);
    if (typeof lines === "string") return lines;
    const order = await tx.dpOrder.create({ data: { plant, vendor: vendor.name, orderedOn: date(today), promisedOn: f.promisedOn ? date(f.promisedOn) : null, remark: remark || null, createdBy: by } });
    for (const l of lines) await tx.dpOrderLine.create({ data: { orderId: order.id, itemCode: l.itemCode, qty: l.qty, rate: l.rate, reqs: { create: l.reqs } } });
    const t = { orderNo: orderNo(order.id), vendor: vendor.name, supplierCode: vendor.supplierCode, plant, promisedOn: f.promisedOn || null, lines: lines.map((l) => ({ itemCode: l.itemCode, item: item.get(l.itemCode)!.name, qty: l.qty, unit: item.get(l.itemCode)!.unit, rate: l.rate })), reqNos: [...new Set(lines.flatMap((l) => l.reqs.map((r) => r.reqNo)))].sort((a, b) => a - b) };
    return { orderId: order.id, orderNo: t.orderNo, vendorMessage: vendorMessage(t), poRequest: poRequest(t), said: lines.map((l) => `${l.qty} × ${l.itemCode}${l.rate === null ? "" : ` @ ${l.rate}`} (req ${l.reqs.map((r) => `${r.reqNo}: ${r.qty}`).join(", ")}${l.extra ? `; ${l.extra} extra` : ""})`).join("; ") };
  }, TX);
  if (typeof done === "string") return { error: done };
  await log(by, "order", done.orderId, "placed", null, `${vendor.name}, ${plant}: ${done.said}${f.promisedOn ? `, promised ${f.promisedOn}` : ""}${remark ? ` – ${remark}` : ""}`);
  return { orderId: done.orderId, orderNo: done.orderNo, vendorMessage: done.vendorMessage, poRequest: done.poRequest };
}

const openOrder = async (orderId: number) => {
  const o = await db().dpOrder.findUnique({ where: { id: Number(orderId) }, include: { lines: true } });
  return !o ? "No such order. Reload the page." : o.status === "CANCELLED" ? `Order ${orderNo(o.id)} is cancelled.` : o;
};

/** The PO number raised in ERP for an order (the app only records it). `warning`: the number is already on another vendor's order. */
export async function setPoNo(by: string, orderId: number, poNo: string): Promise<{ error: string } | { warning: string | null }> {
  const o = await openOrder(orderId);
  if (typeof o === "string") return { error: o };
  const no = text(poNo, 40).toUpperCase().replace(/\s+/g, "");
  if (!no) return { error: "Give the PO number." };
  const others = await db().dpOrder.findMany({ where: { poNo: no, id: { not: o.id }, status: { not: "CANCELLED" } }, select: { id: true, vendor: true } });
  await db().dpOrder.update({ where: { id: o.id }, data: { poNo: no, poBy: by, poAt: new Date() } });
  await log(by, "order", o.id, "PO no.", o.poNo, no);
  const other = others.find((x) => x.vendor !== o.vendor);
  return { warning: other ? `PO ${no} is also on order ${orderNo(other.id)} of ${other.vendor}: check the number.` : null };
}

/** The vendor of an opening order that came in as "To fill" (the sheet does not say who an order was placed with). */
export async function setOrderVendor(by: string, orderId: number, vendor: string): Promise<string | null> {
  const o = await openOrder(orderId);
  if (typeof o === "string") return o;
  if (o.vendor !== TO_FILL) return `Order ${orderNo(o.id)} is with ${o.vendor}: to change the vendor, cancel it and place it again.`;
  const v = await db().dpVendor.findUnique({ where: { name: text(vendor, 120) } });
  if (!v || !v.active || v.name === TO_FILL) return "Pick a vendor from the master.";
  await db().dpOrder.update({ where: { id: o.id }, data: { vendor: v.name } });
  await log(by, "order", o.id, "vendor", o.vendor, v.name);
  return null;
}

/** A new promised date; the old one stays in the change log. An empty day takes the date away. */
export async function setPromised(by: string, orderId: number, day: string): Promise<string | null> {
  const o = await openOrder(orderId);
  if (typeof o === "string") return o;
  if (day && !isDay(day)) return "The promised date is not a date.";
  await db().dpOrder.update({ where: { id: o.id }, data: { promisedOn: day ? date(day) : null } });
  await log(by, "order", o.id, "promised date", dayOf(o.promisedOn), day || null);
  return null;
}

export async function saveOrderRemark(by: string, orderId: number, remark: string): Promise<string | null> {
  const o = await openOrder(orderId);
  if (typeof o === "string") return o;
  if (String(remark ?? "").trim().length > 500) return "A remark can be 500 characters at most.";
  await db().dpOrder.update({ where: { id: o.id }, data: { remark: text(remark) || null } });
  await log(by, "order", o.id, "remark", o.remark, text(remark) || null);
  return null;
}

/** Cancels an order: with a reason, and only while nothing of it has been received. Its requisitions are to order again. */
export async function cancelOrder(by: string, orderId: number, reason: string): Promise<string | null> {
  const o = await openOrder(orderId);
  if (typeof o === "string") return o;
  const why = text(reason);
  if (!why) return "Give the reason for cancelling the order.";
  const state = await loadOrderState();
  if (o.lines.some((l) => (state.byLine.get(l.id)?.all ?? 0) > 0)) return `Order ${orderNo(o.id)} has received material: it cannot be cancelled.`;
  await db().dpOrder.update({ where: { id: o.id }, data: { status: "CANCELLED", cancelReason: why } });
  await log(by, "order", o.id, "cancelled", "OPEN", why);
  return null;
}

/** Links typed arrivals to their GRN lines where that is unambiguous (after each ERP sync, and after an arrival is typed). */
export async function runAutoMatch(by = "System (GRN match)") {
  const state = await loadOrderState();
  const links = autoMatch(state.lines, state.arrivals, state.grns);
  for (const l of links) {
    await db().dpReceipt.update({ where: { id: l.receiptId }, data: { grnVrNo: l.vrNo, grnSlNo: l.slNo, matchedBy: by } });
    await log(by, "receipt", l.receiptId, "GRN matched", null, `${l.vrNo} line ${l.slNo}`);
  }
  return { matched: links.length };
}

export type ReceiptForm = { lineId: number; qty: number; arrivedOn: string; invoiceNo: string; photoPath: string | null; note: string };

/** Material arrived on an order line: typed by purchase or stores, provisional until its GRN comes. */
export async function addReceipt(by: string, f: ReceiptForm, today = plantToday()): Promise<string | null> {
  const qty = Number(f.qty);
  if (!(Number.isFinite(qty) && qty > 0)) return "The quantity must be more than 0.";
  if (!isDay(f.arrivedOn) || f.arrivedOn > today) return "The arrival date cannot be in the future.";
  const line = await db().dpOrderLine.findUnique({ where: { id: Number(f.lineId) }, include: { order: true } });
  if (!line) return "Pick the order line the material came on.";
  if (line.order.status !== "OPEN") return `Order ${orderNo(line.orderId)} is cancelled.`;
  if (f.arrivedOn < dayOf(line.order.orderedOn)!) return `The arrival cannot be before the order (${dayOf(line.order.orderedOn)}).`;
  const r = await db().dpReceipt.create({ data: { lineId: line.id, qty, arrivedOn: date(f.arrivedOn), invoiceNo: text(f.invoiceNo, 60) || null, photoPath: f.photoPath || null, note: text(f.note) || null, createdBy: by } });
  await log(by, "receipt", r.id, "arrived", null, `${qty} on ${orderNo(line.orderId)} ${line.itemCode}, ${f.arrivedOn}${f.invoiceNo ? `, invoice ${text(f.invoiceNo, 60)}` : ""}`);
  await runAutoMatch();
  return null;
}

/** Takes a typed arrival out (a wrong entry); its GRN, if any, then counts by itself. */
export async function cancelReceipt(by: string, id: number): Promise<string | null> {
  const r = await db().dpReceipt.findUnique({ where: { id: Number(id) } });
  if (!r || r.cancelledAt) return "This entry is no longer there. Reload the page.";
  await db().dpReceipt.update({ where: { id: r.id }, data: { cancelledAt: new Date(), cancelledBy: by } });
  await log(by, "receipt", r.id, "cancelled", r.qty, null);
  return null;
}

const freeGrn = async (vrNo: string, slNo: string) => {
  const g = await db().dpGrnLine.findUnique({ where: { vrNo_slNo: { vrNo: String(vrNo), slNo: String(slNo) } } });
  if (!g) return "This GRN line is no longer in the ERP copy. Reload the page.";
  return (await db().dpReceipt.findFirst({ where: { grnVrNo: g.vrNo, grnSlNo: g.slNo, cancelledAt: null } })) ? `GRN ${g.vrNo} is already matched to an arrival.` : g;
};

/** Matches a typed arrival to a GRN line by hand ("Match GRN", "Accept GRN"): from then on the GRN quantity counts. */
export async function matchGrn(by: string, receiptId: number, vrNo: string, slNo: string): Promise<string | null> {
  const r = await db().dpReceipt.findUnique({ where: { id: Number(receiptId) }, include: { line: true } });
  if (!r || r.cancelledAt) return "This entry is no longer there. Reload the page.";
  if (r.grnVrNo) return "This arrival is already matched to a GRN.";
  const g = await freeGrn(vrNo, slNo);
  if (typeof g === "string") return g;
  if (g.itemCode !== r.line.itemCode) return "The GRN is of another item.";
  await db().dpReceipt.update({ where: { id: r.id }, data: { grnVrNo: g.vrNo, grnSlNo: g.slNo, matchedBy: by } });
  await log(by, "receipt", r.id, "GRN matched", `arrival ${r.qty}`, `${g.vrNo} line ${g.slNo}: ${g.qty}`);
  return null;
}

/** A GRN whose PO is on no order ("Link to an order"): it is put on the order line it belongs to, as a matched arrival. */
export async function linkGrn(by: string, lineId: number, vrNo: string, slNo: string): Promise<string | null> {
  const g = await freeGrn(vrNo, slNo);
  if (typeof g === "string") return g;
  const line = await db().dpOrderLine.findUnique({ where: { id: Number(lineId) }, include: { order: true } });
  if (!line || line.order.status !== "OPEN") return "Pick an open order line.";
  if (line.itemCode !== g.itemCode) return "The order line is of another item.";
  const r = await db().dpReceipt.create({ data: { lineId: line.id, qty: g.qty, arrivedOn: g.day, note: `GRN ${g.vrNo} (PO ${g.poNo}) linked by hand`, grnVrNo: g.vrNo, grnSlNo: g.slNo, matchedBy: by, createdBy: by } });
  await log(by, "receipt", r.id, "GRN linked to order", `PO ${g.poNo}`, `${orderNo(line.orderId)}: ${g.qty}`);
  return null;
}

/** More received than ordered, accepted with a reason: the line leaves To check until more comes. */
export async function acceptExcess(by: string, lineId: number, reason: string): Promise<string | null> {
  const why = text(reason);
  if (!why) return "Give the reason for accepting the excess.";
  const state = await loadOrderState();
  const line = state.lines.find((l) => l.lineId === Number(lineId));
  const over = line ? r3((state.byLine.get(line.lineId)?.all ?? 0) - line.qty) : 0;
  if (!line || over <= line.tol) return "Nothing is in excess on this order line now. Reload the page.";
  await log(by, "order_line", line.lineId, "excess accepted", null, `${over} – ${why}`); // the quantity leads: read back by To check
  return null;
}

/** Closes a requisition short: what is left of it will not come. With a reason. */
export async function shortClose(by: string, reqNo: number, reason: string): Promise<string | null> {
  const why = text(reason);
  if (!why) return "Give the reason for closing this requisition short.";
  const r = await db().dpRequisition.findUnique({ where: { reqNo: Number(reqNo) } });
  if (!r) return "No such requisition.";
  if (r.status === "CLOSED" || r.approval === "CANCELLED") return "This requisition is already closed.";
  await db().dpRequisition.update({ where: { reqNo: r.reqNo }, data: { status: "CLOSED", closedBy: by, closedAt: new Date(), closeReason: why } });
  await log(by, "requisition", r.reqNo, "short-closed", r.status, why);
  return null;
}
