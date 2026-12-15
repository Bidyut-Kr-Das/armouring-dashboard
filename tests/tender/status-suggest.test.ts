// Next step after a status update (Puja, 15-Dec-26): from the second status update on.
import { test, vi } from 'vitest';
vi.setConfig({ testTimeout: 30_000 });
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import type { Db } from '../../lib/tender/sql.ts';
import { schemaSql } from './_schema.ts';
import { statusHistory, suggestNextStep } from '../../lib/tender/status-suggest.ts';

test('one status: no suggestion; two statuses: the model gets both, oldest first, and the suggestion is kept', async () => {
  const db = new PGlite() as unknown as Db;
  await (db as unknown as PGlite).exec(schemaSql());
  await db.query(`INSERT INTO enquiry (docket_no, master, party_name) VALUES ('ENQ-9-25-26', 'smartsheet', 'Alpha EPC')`);
  const status = (v: string, at: string) => db.query(`INSERT INTO audit_log (id, at, actor, action, table_name, pk, changes) VALUES (nextval('audit_log_id_seq'), $2::timestamptz, 'puja', 'UPDATE', 'SmartsheetTender', 'ENQ-9-25-26', $1::jsonb)`,
    [JSON.stringify({ status: { old: null, new: v } }), at]);
  let asked = '';
  const client = { messages: { parse: async (req: { messages: { content: string }[] }) => { asked = req.messages[0].content; return { stop_reason: 'end_turn', parsed_output: { next_step: 'Call the buyer for the tender result.', why: 'No movement since the offer.' } }; } } } as never;
  await status('Offer sent', '2026-12-10T05:00:00Z');
  assert.equal(await suggestNextStep(db, client, 'ENQ-9-25-26'), null);
  await status('HE IS WAITING FOR OUR QUOTATION', '2026-12-15T05:00:00Z');
  const r = await suggestNextStep(db, client, 'ENQ-9-25-26');
  assert.equal(r?.suggestion, 'Call the buyer for the tender result.');
  assert.ok(asked.indexOf('Offer sent') < asked.indexOf('WAITING FOR OUR QUOTATION'));
  assert.equal((await statusHistory(db, 'ENQ-9-25-26')).length, 2);
  assert.equal((await db.query(`SELECT count(*)::int AS n FROM status_suggestion`)).rows[0].n, 1);
});
