import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { PgStore } from '../src/lib/pg-store.ts';
import { loadOrders } from '../src/lib/adapters/tenders.ts';

test('SQL applies, view joins contract to docket, PgStore round-trips', async () => {
  const pg = new PGlite();
  const db = { query: async (sql: string, params?: unknown[]) => ({ rows: (await pg.query(sql, params as never[])).rows as never[] }) };
  await pg.exec(readFileSync('sql/001_app_link.sql', 'utf8'));
  await pg.exec(readFileSync('sql/001_app_link.sql', 'utf8')); // idempotent

  await pg.exec(`
    insert into erp_qtn (quotation_no, enquiry_no, item_code, utility) values ('LD258-00001','ENQ-16528-25-26','FC3700003','GETCO');
    insert into erp_cont (contract_no, item_code, quotation_no, contract_qty, party_name, schedule_end)
      values ('S326Y-00005','FC3700003','LD258-00001',30,'GUJARAT ENERGY','2026-09-30'),
             ('S999Y-00001','FA1','NOQTN',5,'NO DOCKET',null);`);

  const orders = await loadOrders(db);
  assert.equal(orders.length, 2);
  const a = orders.find((o) => o.contractVrNo === 'S326Y-00005')!;
  assert.deepEqual([a.docketNo, a.utility, a.orderedQty, a.scheduleEnd], ['ENQ-16528-25-26', 'GETCO', 30, '2026-09-30']);
  assert.equal(orders.find((o) => o.contractVrNo === 'S999Y-00001')!.docketNo, undefined);

  const store = new PgStore(db);
  await store.saveLink({ orderKey: 'S326Y-00005|FC3700003', planRef: 'P1', method: 'manual', confidence: 'confirmed' }, 'puja');
  await store.saveLink({ orderKey: 'S999Y-00001|FA1', planRef: 'P1', method: 'manual', confidence: 'confirmed' }, 'puja'); // upsert
  const links = await store.confirmedLinks();
  assert.equal(links.length, 1);
  assert.equal(links[0]!.orderKey, 'S999Y-00001|FA1');
  await store.logEvent({ at: new Date().toISOString(), user: 'puja', cmd: 'status', result: 'ok' });
  assert.equal((await store.recentEvents(5)).length, 1);
  await store.removeLink('P1');
  assert.equal((await store.confirmedLinks()).length, 0);
});
