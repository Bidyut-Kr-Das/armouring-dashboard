import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapPlans, pickRows } from '../src/lib/adapters/clubrun.ts';
import { aggregateDispatches } from '../src/lib/adapters/tenders.ts';

test('Club & Run mapper converts names, numbers with commas, dates', () => {
  const rows = mapPlans(
    [{ id: 7, contract_no: 'S326Y-00005', qty: '1,250', plan_date: '2026-09-20', party: ' GETCO ' }, { id: '', qty: 1 }],
    { planRef: 'id', contractNo: 'contract_no', plannedQty: 'qty', plannedDate: 'plan_date', customer: 'party' },
  );
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0]!.planRef, rows[0]!.plannedQty, rows[0]!.plannedDate, rows[0]!.customer], ['7', 1250, '2026-09-20', 'GETCO']);
  assert.throws(() => mapPlans([], {}), /planRef/);
});

test('row picker handles root array, data key, custom path', () => {
  assert.equal(pickRows([{ a: 1 }]).length, 1);
  assert.equal(pickRows({ data: [{ a: 1 }, { a: 2 }] }).length, 2);
  assert.equal(pickRows({ x: { rows: [{ a: 1 }] } }, 'x.rows').length, 1);
  assert.throws(() => pickRows({ nope: 1 }), /row array/);
});

test('dispatch aggregation sums supply-history invoices per contract + item', () => {
  const d = aggregateDispatches([
    { contractVrNo: 'S326Y-00005', itemCode: 'FC3700003', invoiceQty: '10.00', saleBillDate: '2026-08-14' },
    { contractVrNo: 's326y-00005', itemCode: 'FC3700003', invoiceQty: 10.02, saleBillDate: '2026-08-14' },
    { contractVrNo: 'S326Y-00005', itemCode: 'OTHER', invoiceQty: 1 },
    { invoiceQty: 5 },
  ]);
  assert.equal(d.length, 2);
  assert.equal(d.find((x) => x.itemCode === 'FC3700003')!.dispatchedQty.toFixed(2), '20.02');
});
