// Variable offers (Puja, 15-Dec-26): base date checked twice before the client is mailed; PV realisation helpers.
import { test, vi } from 'vitest';
vi.setConfig({ testTimeout: 30_000 });
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import type { Db } from '../../lib/tender/sql.ts';
import { schemaSql } from './_schema.ts';
import { addItem, createEnquiry, updateItem } from '../../lib/tender/enquiry-write.ts';
import { decideBaseDate, ensureBaseDates, firstDate, scanBaseDate, type CheckResult } from '../../lib/tender/pv-base-date.ts';
import { applicableToday } from '../../lib/tender/pv-realisation.ts';
import type { FeedThread } from '../../lib/tender/mail-match.ts';
import type { Mail } from '../../lib/tender/price-move.ts';

let pglite: PGlite | undefined;
async function freshDb() {
  pglite ??= new PGlite();
  await pglite.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public;' + schemaSql());
  return pglite as unknown as Db;
}
const thread = (body: string, ocr = ''): FeedThread => ({ thread_id: 't1', subject: 'RFQ cables', body, ocr_text: ocr } as unknown as FeedThread);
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

async function variableDocket(db: Db) {
  const { docketNo } = await createEnquiry(db, { party_name: 'Alpha EPC', enquiry_from_email: 'buyer@alpha.example', enquiry_tender_no: 'ALP/118' }, 'mail-ingest');
  await db.query(`UPDATE enquiry SET price_basis = 'Price Variation' WHERE docket_no = $1`, [docketNo]);
  const { id } = await addItem(db, docketNo, { party_item_name: '1.1kV 4C x 240 AL XLPE', qty: 3, unit: 'KM' }, 'mail-ingest');
  await db.query(`UPDATE enquiry_item SET offer_basis = 'VARIABLE' WHERE id::text = $1`, [id]);
  return { docketNo, id };
}

test('ensureBaseDates: found in the attachment text -> line filled with its source, no mail', async () => {
  const db = await freshDb(); const { docketNo, id } = await variableDocket(db);
  const sent: Mail[] = [];
  const r = await ensureBaseDates(db, docketNo, thread('Please quote.', 'Annexure: PV clause IEEMA, base date 01.11.2026'), { send: async m => { sent.push(m); return 'x'; } });
  assert.equal(r.status, 'FOUND');              // a date found by either check fills the line; only the client mail needs both checks
  assert.equal(sent.length, 0);
  const line = (await db.query(`SELECT to_char(base_date, 'YYYY-MM-DD') AS d, base_date_source FROM enquiry_item WHERE id::text = $1`, [id])).rows[0];
  assert.equal(line.d, '2026-11-01');
  assert.match(line.base_date_source, /check 1/);
}, 30_000);

test('ensureBaseDates: a Laser Tender (government utility) docket is never mailed (Puja, 21-Dec-26)', async () => {
  const db = await freshDb(); const { docketNo } = await variableDocket(db);
  await db.query(`UPDATE enquiry SET enquiry_category = 'Laser Tender' WHERE docket_no = $1`, [docketNo]);
  const sent: Mail[] = [];
  const client = { messages: { parse: async () => ({ stop_reason: 'end_turn', parsed_output: { mentioned: false, base_date: null, quote: null, rule: null }, usage: {} }) } } as never;
  const r = await ensureBaseDates(db, docketNo, thread('Please quote your best price, PV basis.'), { client, send: async m => { sent.push(m); return 'msg-1'; } });
  assert.equal(r.status, 'HELD');
  assert.equal(sent.length, 0);
});

test('ensureBaseDates: nothing in the mail, both checks clean -> client mailed once, logged', async () => {
  const db = await freshDb(); const { docketNo } = await variableDocket(db);
  const sent: Mail[] = [];
  const client = { messages: { parse: async () => ({ stop_reason: 'end_turn', parsed_output: { mentioned: false, base_date: null, quote: null, rule: null }, usage: {} }) } } as never;
  const r = await ensureBaseDates(db, docketNo, thread('Please quote your best price, PV basis.'), { client, send: async m => { sent.push(m); return 'msg-1'; } });
  assert.equal(r.status, 'SENT');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'buyer@alpha.example');
  assert.match(sent[0].body, /base date/);
  const again = await ensureBaseDates(db, docketNo, thread('Please quote your best price, PV basis.'), { client, send: async m => { sent.push(m); return 'msg-2'; } });
  assert.equal(again.status, 'ALREADY_ASKED');
  assert.equal(sent.length, 1);
  const log = (await db.query(`SELECT status, message_id FROM pv_base_date_query WHERE docket_no = $1`, [docketNo])).rows;
  assert.deepEqual(log, [{ status: 'SENT', message_id: 'msg-1' }]);
}, 30_000);

test('ensureBaseDates: check 2 finds the date with proof -> line filled, nothing sent', async () => {
  const db = await freshDb(); const { docketNo, id } = await variableDocket(db);
  const body = 'Rates on PV basis. Base month for IEEMA indices: October 2026.';
  const client = { messages: { parse: async () => ({ stop_reason: 'end_turn', parsed_output: { mentioned: true, base_date: '2026-10-01', quote: 'Base month for IEEMA indices: October 2026', rule: null }, usage: {} }) } } as never;
  let sent = 0;
  const r = await ensureBaseDates(db, docketNo, thread(body), { client, send: async () => { sent++; return 'x'; } });
  assert.equal(r.status, 'FOUND');
  assert.equal(sent, 0);
  const line = (await db.query(`SELECT to_char(base_date, 'YYYY-MM-DD') AS d, base_date_source FROM enquiry_item WHERE id::text = $1`, [id])).rows[0];
  assert.equal(line.d, '2026-10-01');
  assert.match(line.base_date_source, /mail/);
}, 30_000);

test('a base date typed on the screen records who typed it', async () => {
  const db = await freshDb(); const { id } = await variableDocket(db);
  await updateItem(db, id, { base_date: '2026-09-01' }, 'puja@example.com');
  const line = (await db.query(`SELECT base_date_source FROM enquiry_item WHERE id::text = $1`, [id])).rows[0];
  assert.equal(line.base_date_source, 'typed by puja@example.com');
}, 30_000);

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
