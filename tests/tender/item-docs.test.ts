// GTP / CSD / drum drawing per item line (Puja, 15-Dec-26): made only when required, only on a click.
import { test, vi } from 'vitest';
vi.setConfig({ testTimeout: 30_000 });
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import type { Db } from '../../lib/tender/sql.ts';
import { schemaSql } from './_schema.ts';
import { addItem, createEnquiry } from '../../lib/tender/enquiry-write.ts';
import { isRequired, requestDocketGtp, requestItemDocument } from '../../lib/tender/item-docs.ts';

let pglite: PGlite | undefined;
async function freshDb() {
  pglite ??= new PGlite();
  await pglite.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public;' + schemaSql());
  return pglite as unknown as Db;
}
const ME = { email: 'puja@example.com', role: 'admin' };

test('required: the line wins, a blank line follows the docket', () => {
  assert.equal(isRequired(null, 'Required as per Client'), true);
  assert.equal(isRequired('', 'Not required'), false);
  assert.equal(isRequired('Not required', 'Required'), false);
  assert.equal(isRequired('Required', null), true);
  assert.equal(isRequired(null, null), false);
  assert.equal(isRequired(null, 'NA'), false);
});

test('a document that is not required is not made; a required CSD is drawn in the app (built-in generator, 15-Dec-26)', async () => {
  const db = await freshDb();
  const { docketNo } = await createEnquiry(db, { party_name: 'Alpha EPC', csd_requirement: 'Required' }, 'mail-ingest');
  const { id } = await addItem(db, docketNo, { party_item_name: '1.1kV 4C x 240 AL XLPE', qty: 3, unit: 'KM' }, 'mail-ingest');
  const dd = await requestItemDocument(db, ME, id, 'DD');
  assert.equal(dd.ok, false);
  assert.equal(!dd.ok && dd.status, 409);
  const csd = await requestItemDocument(db, ME, id, 'CSD');
  assert.equal(csd.ok && csd.status, 'GENERATED');
  const rows = (await db.query(`SELECT kind, status, requested_by FROM item_document`)).rows;
  assert.deepEqual(rows, [{ kind: 'CSD', status: 'GENERATED', requested_by: 'puja@example.com' }]);
  const gtp = await requestItemDocument(db, ME, id, 'GTP');
  assert.equal(!gtp.ok && gtp.error, 'No ERP item proposed on this line yet: the GTP needs the ERP item'); // not refused for "not required"
  assert.equal((await requestItemDocument(db, null, id, 'CSD')).ok, false);
});

test('a GTP is made whether or not it is required; a docket makes the required lines, or every line where none is (user, 17-Dec-26)', async () => {
  const db = await freshDb();
  const { docketNo } = await createEnquiry(db, { party_name: 'Alpha EPC', gtp_requirement: 'Not required' }, 'mail-ingest');
  const a = await addItem(db, docketNo, { party_item_name: 'A', propose_erp_item: 'Cable A@FA1', qty: 1, unit: 'KM' }, 'mail-ingest');
  const b = await addItem(db, docketNo, { party_item_name: 'B', propose_erp_item: 'Cable B@FA2', qty: 1, unit: 'KM' }, 'mail-ingest');
  const line = await requestItemDocument(db, ME, a.id, 'GTP');
  assert.equal(line.ok && line.status, 'GENERATING');
  await db.query(`UPDATE gtp_auto_run SET "status" = 'done'`);
  const all = await requestDocketGtp(db, ME, docketNo);
  assert.deepEqual(all.ok && all.itemIds, [String(a.id), String(b.id)]);
  await db.query(`UPDATE gtp_auto_run SET "status" = 'done'`);
  await db.query(`UPDATE enquiry_item SET gtp_required = 'Required' WHERE id::text = $1`, [String(b.id)]);
  const one = await requestDocketGtp(db, ME, docketNo);
  assert.deepEqual(one.ok && one.itemIds, [String(b.id)]);
});
