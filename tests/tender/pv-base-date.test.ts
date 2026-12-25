// Variable offers (Puja, 15-Dec-26): base date checked twice before the client is mailed; PV realisation helpers.
import { test, vi } from 'vitest';
vi.setConfig({ testTimeout: 30_000 });
import assert from 'node:assert/strict';
import { decideBaseDate, firstDate, scanBaseDate, type CheckResult } from '../../lib/tender/pv-base-date.ts';
import { applicableToday } from '../../lib/tender/pv-realisation.ts';

const none: CheckResult = { ran: true, date: null, quote: null, mentions: [] };

test('firstDate reads the usual Indian date forms, day first', () => {
  assert.equal(firstDate(': 01.10.2026 as per IEEMA'), '2026-10-01');
  assert.equal(firstDate(' is 5/9/26'), '2026-09-05');
  assert.equal(firstDate(' 1st October 2026'), '2026-10-01');
  assert.equal(firstDate(' month: October 2026'), '2026-10-01');
  assert.equal(firstDate(' 2026-11-01'), '2026-11-01');
  assert.equal(firstDate(' to be advised'), null);
});

test('check 1 finds a base date next to its words, and records a mention without a date', () => {
  const a = scanBaseDate('Prices subject to PV as per IEEMA. Base date: 01.10.2026. Delivery 3 months.');
  assert.equal(a.date, '2026-10-01');
  const b = scanBaseDate('PV as per IEEMA, base date shall be one month prior to the date of bid opening.');
  assert.equal(b.date, null);
  assert.equal(b.mentions.length, 1);
  assert.equal(scanBaseDate('Please quote your best rates.').mentions.length, 0);
});

test('decision: mail the client only when both checks ran and found nothing at all', () => {
  assert.deepEqual(decideBaseDate(none, none), { kind: 'ASK' });
  assert.equal(decideBaseDate(none, { ...none, ran: false, note: 'no AI key' }).kind, 'HOLD');
  assert.equal(decideBaseDate({ ...none, mentions: ['base date shall be ...'] }, none).kind, 'HOLD');
  assert.equal(decideBaseDate({ ...none, date: '2026-10-01', quote: 'x' }, { ...none, date: '2026-09-01', quote: 'y' }).kind, 'HOLD');
  const f = decideBaseDate({ ...none, date: '2026-10-01', quote: 'Base date: 01.10.2026' }, none);
  assert.equal(f.kind, 'FOUND');
  assert.equal(f.kind === 'FOUND' && f.date, '2026-10-01');
});

test('applicableToday: ERP days code -> its month; free text -> latest monthly index', () => {
  const a = applicableToday('PMA-IE', '2026-12-15');
  assert.equal(a.spec.kind, 'MONTHLY');
  const b = applicableToday('one month prior to dispatch', '2026-12-15');
  assert.deepEqual(b.spec, { kind: 'MONTHLY', month: '2026-12-01' });
  assert.match(b.note ?? '', /not a days code/);
});

test('realise: IEEMA PV from base month to today, ceiling applied, realisation = base price + PV', async () => {
  const { realise } = await import('../../lib/tender/pv-realisation.ts');
  const series = { AL: [{ date: '2026-10-01', value: 200 }, { date: '2026-12-01', value: 260 }] };
  const line = { docket: 'ENQ-1-25-26-A', revision: 1, itCode: 'IT001', erpItem: 'AL XLPE@FG001', unit: 'KM', qty: 2, priceExGst: 1000, rmCost: 600, inputs: {},
    offerBasis: 'VARIABLE', formula: 'IEEMA', baseDate: '2026-10-01', terms: 'dispatch', indexRule: null, ceilingPct: null };
  const r = realise(line, [], { 'ITEM CODE': 'FG001', AlF: '1' }, series, '2026-12-15');
  assert.equal(r.pvUncapped, 60);
  assert.equal(r.pvToday, 60);
  assert.equal(r.realisation, 1060);
  assert.equal(r.status, 'NOT COMPUTED');           // today's price needs the stored costing inputs
  const capped = realise({ ...line, ceilingPct: 0.05 }, [], { 'ITEM CODE': 'FG001', AlF: '1' }, series, '2026-12-15');
  assert.equal(capped.pvToday, 50);
  const cacmai = realise({ ...line, formula: 'CACMAI' }, [], { 'ITEM CODE': 'FG001', AlF: '1' }, series, '2026-12-15');
  assert.equal(cacmai.pvToday, null);
  assert.ok(cacmai.notes.some(n => /CACMAI formula not verified/.test(n)));
});
