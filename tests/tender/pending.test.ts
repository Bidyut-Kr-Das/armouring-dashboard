// Pending dockets (Puja, 15-Dec-26): no quotation no. = not quoted; no costing = not costed.
import { test, vi } from 'vitest';
vi.setConfig({ testTimeout: 30_000 });
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import type { Db } from '../../lib/tender/sql.ts';
import { schemaSql } from './_schema.ts';
import { processPending } from '../../lib/tender/pending.ts';

test('pending = not quoted and not lost; a docket with no proposed item is logged with the reason, quoted ones are left alone', async () => {
  const db = new PGlite() as unknown as Db;
  await (db as unknown as PGlite).exec(schemaSql());
  await db.query(`INSERT INTO enquiry (docket_no, master, quotation_no, lost_still_scope, enquiry_date) VALUES
    ('ENQ-1-25-26', 'smartsheet', NULL, NULL, '2026-12-14'), ('ENQ-2-25-26', 'smartsheet', 'LQ26Y-1', NULL, '2026-12-14'),
    ('ENQ-3-25-26', 'smartsheet', NULL, 'LOST', '2026-12-14')`);
  await db.query(`INSERT INTO enquiry_item (docket_no, master, party_item_name) VALUES ('ENQ-1-25-26', 'smartsheet', '4C x 16 AL')`);
  const r = await processPending(db, { today: '2026-12-15', budgetMs: 20_000 });
  assert.equal(r.pending, 1);
  assert.equal(r.notCosted, 1);
  assert.deepEqual(r.failed, [{ docket: 'ENQ-1-25-26', reason: 'no ERP item proposed on any line yet' }]);
  const log = (await db.query(`SELECT docket_no, outcome FROM pending_run_log`)).rows;
  assert.deepEqual(log, [{ docket_no: 'ENQ-1-25-26', outcome: 'NOT COSTED' }]);
  const again = await processPending(db, { today: '2026-12-15', budgetMs: 20_000 });
  assert.equal(again.done, 0);                        // tried today already: next day
});
