import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchOrders, statusFor, findOrders } from '../src/lib/engine.ts';
import type { TenderOrder, PlanRow } from '../src/lib/types.ts';

const orders: TenderOrder[] = [
  { contractVrNo: 'S326Y-00005', itemCode: 'FC3700003', poNo: 'ACE(P&C)/SE/442', quotationNo: 'LD258-00001', docketNo: 'ENQ-16528-25-26', customer: 'GUJARAT ENERGY TRANSMISSION CO LIMITED', orderedQty: 30, scheduleEnd: '2026-09-30' },
  { contractVrNo: 'S426Y-00054', itemCode: 'FA0900015', poNo: 'GEMC-511687743487697', quotationNo: 'LG266-00001', docketNo: 'ENQ-18817-25-26', customer: 'EASTERN RAILWAY', orderedQty: 25, scheduleEnd: '2026-07-31' },
  { contractVrNo: 'S226Y-00003', itemCode: 'FA2900039', docketNo: 'ENQ-19300-25-26', customer: 'BHUTAN POWER CORPORATION LIMITED', orderedQty: 40 },
];
const plans: PlanRow[] = [
  { planRef: 'P1', contractNo: 's326y 00005', itemCode: 'FC3700003', plannedQty: 30, producedQty: 10, status: 'In production', plannedDate: '2026-09-20' },
  { planRef: 'P2', poNo: 'gemc-511687743487697', plannedQty: 25, producedQty: 25, status: 'Done', plannedDate: '2026-07-15' },
  { planRef: 'P3', customer: 'Bhutan Power Corporation Ltd', itemCode: 'FA2900039', plannedQty: 41 }, // within 5%, same customer: candidate only
  { planRef: 'P4', contractNo: 'X999', plannedQty: 5 },
];

test('exact keys link automatically, in order of trust', () => {
  const r = matchOrders(orders, plans);
  const byPlan = Object.fromEntries(r.links.map((l) => [l.planRef, l.method]));
  assert.equal(byPlan.P1, 'contract');
  assert.equal(byPlan.P2, 'po');
  assert.equal(r.links.length, 2);
});

test('fuzzy match is only a candidate, never auto-linked', () => {
  const r = matchOrders(orders, plans);
  assert.deepEqual(r.candidates.map((c) => [c.planRef, c.confidence]), [['P3', 'candidate']]);
  assert.ok(!r.links.some((l) => l.planRef === 'P3'));
});

test('unmatched sides are reported', () => {
  const r = matchOrders(orders, plans);
  assert.deepEqual(r.unmatchedPlans.map((p) => p.planRef), ['P4']);
  assert.deepEqual(r.unmatchedOrders.map((o) => o.contractVrNo), ['S226Y-00003']);
});

test('confirmed links are kept and block re-matching of that plan', () => {
  const r = matchOrders(orders, plans, [{ orderKey: 'S226Y-00003|FA2900039', planRef: 'P3', method: 'manual', confidence: 'confirmed' }]);
  assert.ok(r.links.some((l) => l.planRef === 'P3' && l.confidence === 'confirmed'));
  assert.equal(r.candidates.length, 0);
  assert.equal(r.unmatchedOrders.length, 0);
});

test('item code mismatch stops a contract-number link', () => {
  const r = matchOrders([orders[0]!], [{ planRef: 'PX', contractNo: 'S326Y-00005', itemCode: 'OTHER', plannedQty: 3 }]);
  assert.equal(r.links.length, 0);
});

test('status: late and not dispatched is flagged; dispatched clears it', () => {
  const { links } = matchOrders(orders, plans);
  const today = new Date('2026-12-07');
  const s = statusFor(orders[1]!, links, plans, [], today); // produced 25 of 25, nothing dispatched, schedule 31 Jul
  assert.equal(s.state, 'produced');
  assert.equal(s.lateDays, 129);
  assert.ok(s.flags.some((f) => f.includes('past contract schedule')));
  const d = statusFor(orders[1]!, links, plans, [{ contractVrNo: 's426y-00054', itemCode: 'FA0900015', dispatchedQty: 25 }], today);
  assert.equal(d.state, 'dispatched');
  assert.equal(d.lateDays, 0);
});

test('status: no plan and plan after schedule are flagged', () => {
  const { links } = matchOrders(orders, plans);
  const s = statusFor(orders[2]!, links, plans, [], new Date('2026-12-07'));
  assert.equal(s.state, 'no-plan');
  assert.ok(s.flags.includes('no production plan linked'));
  const late = statusFor({ ...orders[0]!, scheduleEnd: '2026-09-01' }, links, plans, [], new Date('2026-08-01'));
  assert.ok(late.flags.includes('planned date is after contract schedule end'));
});

test('findOrders matches docket, contract, PO and quotation no, normalised', () => {
  assert.equal(findOrders(orders, 'enq-16528-25-26').length, 1);
  assert.equal(findOrders(orders, 'S326Y 00005').length, 1);
  assert.equal(findOrders(orders, 'LG266-00001').length, 1);
  assert.equal(findOrders(orders, 'nothing').length, 0);
});
