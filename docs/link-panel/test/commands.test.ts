import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleCommand } from '../src/lib/commands.ts';
import { MemoryStore, type Sources } from '../src/lib/store.ts';

const sources: Sources = {
  orders: async () => [
    { contractVrNo: 'S326Y-00005', itemCode: 'FC3700003', docketNo: 'ENQ-16528-25-26', customer: 'GETCO', orderedQty: 30, scheduleEnd: '2026-09-30' },
    { contractVrNo: 'S226Y-00003', itemCode: 'FA2900039', docketNo: 'ENQ-19300-25-26', customer: 'Bhutan Power Corporation', orderedQty: 40 },
    { contractVrNo: 'M1', itemCode: 'A', customer: 'X' },
    { contractVrNo: 'M1', itemCode: 'B', customer: 'X' },
  ],
  plans: async () => [
    { planRef: 'P1', contractNo: 'S326Y-00005', plannedQty: 30, producedQty: 5 },
    { planRef: 'P3', customer: 'Bhutan Power Corp', itemCode: 'FA2900039', plannedQty: 40 },
    { planRef: 'P9', contractNo: 'ZZ' },
  ],
  dispatches: async () => [],
};
const now = () => new Date('2026-12-07');
const planner = { id: 'puja', role: 'planner' as const };
const viewer = { id: 'view', role: 'viewer' as const };

test('help, status, show', async () => {
  const store = new MemoryStore();
  assert.ok((await handleCommand('help', { user: viewer, store, sources, now })).lines.length > 5);
  const st = await handleCommand('status', { user: viewer, store, sources, now });
  assert.match(st.lines[0]!, /orders 4/);
  const sh = await handleCommand('show enq-16528-25-26', { user: viewer, store, sources, now });
  assert.match(sh.lines.join('\n'), /IN-PRODUCTION/);
  assert.match(sh.lines.join('\n'), /LATE 68 d/);
});

test('viewer cannot write; planner must confirm; confirm token is per user', async () => {
  const store = new MemoryStore();
  const denied = await handleCommand('accept P3', { user: viewer, store, sources, now });
  assert.match(denied.lines[0]!, /read-only/);

  const ask = await handleCommand('accept P3', { user: planner, store, sources, now });
  assert.ok(ask.confirm);
  assert.equal(store.links.length, 0, 'nothing written before confirm');

  const other = await handleCommand(`confirm ${ask.confirm!.token}`, { user: { id: 'someone', role: 'planner' }, store, sources, now });
  assert.match(other.lines[0]!, /nothing to confirm/);

  const done = await handleCommand(`confirm ${ask.confirm!.token}`, { user: planner, store, sources, now });
  assert.match(done.lines[0]!, /linked P3/);
  assert.equal(store.links[0]!.confidence, 'confirmed');

  const again = await handleCommand(`confirm ${ask.confirm!.token}`, { user: planner, store, sources, now });
  assert.match(again.lines[0]!, /nothing to confirm/, 'token is single use');
});

test('link asks for the item when a contract has several lines; unlink needs a confirmed link', async () => {
  const store = new MemoryStore();
  const multi = await handleCommand('link M1 P9', { user: planner, store, sources, now });
  assert.match(multi.lines[0]!, /2 item lines/);
  const ok = await handleCommand('link M1:A P9', { user: planner, store, sources, now });
  assert.ok(ok.confirm);
  await handleCommand(`confirm ${ok.confirm!.token}`, { user: planner, store, sources, now });
  assert.equal(store.links.length, 1);

  const auto = await handleCommand('unlink P1', { user: planner, store, sources, now });
  assert.match(auto.lines[0]!, /linked automatically/);
  const rm = await handleCommand('unlink P9', { user: planner, store, sources, now });
  await handleCommand(`confirm ${rm.confirm!.token}`, { user: planner, store, sources, now });
  assert.equal(store.links.length, 0);
});

test('unknown input is not executed; log records commands', async () => {
  const store = new MemoryStore();
  const r = await handleCommand('rm -rf /', { user: viewer, store, sources, now });
  assert.match(r.lines[0]!, /unknown command/);
  const sql = await handleCommand("show x'; drop table app_link;--", { user: viewer, store, sources, now });
  assert.match(sql.lines[0]!, /no order found/);
  const log = await handleCommand('log 5', { user: viewer, store, sources, now });
  assert.ok(log.lines.length >= 2);
});
