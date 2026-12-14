import type { Dispatch, Link, MatchResult, OrderStatus, PlanRow, TenderOrder } from './types';
import { eqKey, nameSimilarity, normKey, orderKeyOf } from './normalize';

const itemOk = (o: TenderOrder, p: PlanRow) => !o.itemCode || !p.itemCode || eqKey(o.itemCode, p.itemCode);

type Pass = { method: Link['method']; test: (o: TenderOrder, p: PlanRow) => boolean };

// Order of trust: contract no, then client PO, then quotation no, then docket no.
const PASSES: Pass[] = [
  { method: 'contract', test: (o, p) => eqKey(o.contractVrNo, p.contractNo) && itemOk(o, p) },
  { method: 'po', test: (o, p) => eqKey(o.poNo, p.poNo) && itemOk(o, p) },
  { method: 'quotation', test: (o, p) => eqKey(o.quotationNo, p.quotationNo) && itemOk(o, p) },
  { method: 'docket', test: (o, p) => eqKey(o.docketNo, p.docketNo) && itemOk(o, p) },
];

/**
 * Match won orders to production-plan rows.
 * - One plan row links to at most one order line; one order line may have several plan rows (lots).
 * - Automatic links use exact keys only. Same item + similar customer + quantity within 5% is only a
 *   CANDIDATE and always needs a person to confirm (never auto-accepted).
 * - `confirmed` are links a person already confirmed or made by hand; they are kept and never re-matched.
 */
export function matchOrders(orders: TenderOrder[], plans: PlanRow[], confirmed: Link[] = []): MatchResult {
  const links: Link[] = [...confirmed];
  const usedPlans = new Set(confirmed.map((l) => l.planRef));

  for (const pass of PASSES) {
    for (const p of plans) {
      if (usedPlans.has(p.planRef)) continue;
      const hit = orders.find((o) => pass.test(o, p));
      if (hit) {
        links.push({ orderKey: orderKeyOf(hit), planRef: p.planRef, method: pass.method, confidence: 'high' });
        usedPlans.add(p.planRef);
      }
    }
  }

  const candidates: Link[] = [];
  for (const p of plans) {
    if (usedPlans.has(p.planRef)) continue;
    if (!p.itemCode) continue;
    for (const o of orders) {
      if (!o.itemCode || !eqKey(o.itemCode, p.itemCode)) continue;
      const sim = nameSimilarity(o.customer ?? o.utility, p.customer);
      const qtyOk =
        o.orderedQty && p.plannedQty ? Math.abs(o.orderedQty - p.plannedQty) / o.orderedQty <= 0.05 : false;
      if (sim >= 0.5 && qtyOk) {
        candidates.push({
          orderKey: orderKeyOf(o),
          planRef: p.planRef,
          method: 'candidate',
          confidence: 'candidate',
          note: `same item, customer similarity ${sim.toFixed(2)}, qty within 5%`,
        });
      }
    }
  }

  const linkedOrders = new Set(links.map((l) => l.orderKey));
  const candPlans = new Set(candidates.map((c) => c.planRef));
  return {
    links,
    candidates,
    unmatchedOrders: orders.filter((o) => !linkedOrders.has(orderKeyOf(o))),
    unmatchedPlans: plans.filter((p) => !usedPlans.has(p.planRef) && !candPlans.has(p.planRef)),
  };
}

const daysBetween = (fromIso: string, to: Date) => Math.floor((to.getTime() - new Date(fromIso).getTime()) / 86400000);

/** Status of one order line, combining its linked plan rows and the dispatches from Supply history. */
export function statusFor(
  order: TenderOrder,
  links: Link[],
  plans: PlanRow[],
  dispatches: Dispatch[],
  today: Date = new Date(),
): OrderStatus {
  const key = orderKeyOf(order);
  const refs = new Set(links.filter((l) => l.orderKey === key).map((l) => l.planRef));
  const mine = plans.filter((p) => refs.has(p.planRef));
  const plannedQty = mine.reduce((s, p) => s + (p.plannedQty ?? 0), 0);
  const producedQty = mine.reduce((s, p) => s + (p.producedQty ?? 0), 0);
  const dispatchedQty = dispatches
    .filter((d) => eqKey(d.contractVrNo, order.contractVrNo) && (!order.itemCode || !d.itemCode || eqKey(d.itemCode, order.itemCode)))
    .reduce((s, d) => s + d.dispatchedQty, 0);

  const ordered = order.orderedQty ?? 0;
  let state: OrderStatus['state'] = 'no-plan';
  if (mine.length) state = 'planned';
  if (producedQty > 0 || mine.some((p) => /prod/i.test(p.status ?? ''))) state = 'in-production';
  if (ordered > 0 && producedQty >= ordered) state = 'produced';
  if (ordered > 0 && dispatchedQty >= ordered) state = 'dispatched';

  const flags: string[] = [];
  let lateDays = 0;
  if (order.scheduleEnd && state !== 'dispatched') {
    const d = daysBetween(order.scheduleEnd, today);
    if (d > 0) {
      lateDays = d;
      flags.push(`past contract schedule by ${d} days (LD / PV effect to be checked)`);
    }
  }
  if (!mine.length) flags.push('no production plan linked');
  if (plannedQty && ordered && plannedQty < ordered) flags.push(`planned ${plannedQty} is less than ordered ${ordered}`);
  if (dispatchedQty > ordered && ordered > 0) flags.push(`dispatched ${dispatchedQty} is more than ordered ${ordered}`);
  if (mine.some((p) => p.plannedDate && order.scheduleEnd && p.plannedDate > order.scheduleEnd)) {
    flags.push('planned date is after contract schedule end');
  }

  return {
    orderKey: key,
    docketNo: order.docketNo,
    contractVrNo: order.contractVrNo,
    itemCode: order.itemCode,
    customer: order.customer ?? order.utility,
    orderedQty: order.orderedQty,
    plans: mine.map((p) => ({
      planRef: p.planRef,
      status: p.status,
      plannedQty: p.plannedQty,
      producedQty: p.producedQty,
      plannedDate: p.plannedDate,
      actualDate: p.actualDate,
    })),
    plannedQty,
    producedQty,
    dispatchedQty,
    scheduleEnd: order.scheduleEnd,
    state,
    lateDays,
    flags,
  };
}

/** Find orders by docket no, contract no, PO no or quotation no (normalised, exact). */
export function findOrders(orders: TenderOrder[], q: string): TenderOrder[] {
  const k = normKey(q);
  if (!k) return [];
  return orders.filter(
    (o) => normKey(o.docketNo) === k || normKey(o.contractVrNo) === k || normKey(o.poNo) === k || normKey(o.quotationNo) === k,
  );
}
