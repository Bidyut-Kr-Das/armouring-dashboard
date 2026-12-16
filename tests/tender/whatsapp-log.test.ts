// The WhatsApp log page's table on a real database: the backfill from the follow-up record and the reading of a target price.
import fs from "node:fs";
import { expect, it } from "vitest";
process.env.TZ = "UTC";
import { PGlite } from "@electric-sql/pglite";
import { MISC_TABLES } from "../../lib/tables/defs-misc.ts";
import type { SqlTableDef } from "../../lib/tables/defs.ts";
import { schemaSql } from "./_schema.ts";

it("backfill and table: the ask, the reply in India time with the AI's reading and the target read from it; every column is served", { timeout: 60_000 }, async () => {
  const pg = new PGlite();
  const log = fs.readFileSync("prisma/migrations/20261216170000_whatsapp_log/migration.sql", "utf8");
  await pg.exec(schemaSql().replace(log, ""));
  await pg.exec(`INSERT INTO enquiry (docket_no, party_name) VALUES ('ENQ-1', 'REGENT');
    INSERT INTO enquiry_followup (id, person, phone, docket, sends, first_sent_at, last_sent_at, reply_text, reply_at, reply_message_id, verdict, verdict_note)
      VALUES ('a', 'PRITIKANA', '919800000001', 'ENQ-1', 2, '2026-12-16 18:40', '2026-12-16 19:00', 'TARGET PRICE 84 (FOR)', '2026-12-16 19:05', 'm1', 'update', 'clear');
    INSERT INTO enquiry_followup (id, person, phone, docket, sends, first_sent_at, last_sent_at) VALUES ('b', 'X', '', 'ENQ-2', 0, now(), now());
    INSERT INTO audit_log (id, at, actor, action, table_name, pk, changes) VALUES
      (9001, now(), 'PRITIKANA (WhatsApp reply)', 'UPDATE', 'SmartsheetTender', 'ENQ-1', '{"status":{"old":null,"new":"TARGET PRICE 84 (FOR)"}}'),
      (9002, now(), 'target-offer', 'TARGET', 'enquiry', 'ENQ-1', '{"status":"9001","target":{"low":84,"high":84,"basis":"other","terms":"FOR","noUnit":true,"paymentTerms":true}}');`);
  await pg.exec(log);
  const def = MISC_TABLES["admin-whatsapp"] as SqlTableDef, src = def.source({ machine: "ADMIN", since: new Date() });
  const rows = (await pg.query<Record<string, unknown>>(`SELECT * FROM ${src.text} ORDER BY at`, src.values as unknown[])).rows;
  expect(rows).toHaveLength(2);
  expect(def.columns.filter((c) => !(c.key in rows[0]))).toEqual([]);
  expect(rows[0]).toMatchObject({ direction: "Sent", type: "Follow-up", party: "REGENT", day: "2026-12-17", text: "Text not kept: sent before this log began. Follow-up, sent 2 time(s), last on 17-12-2026 00:30" });
  expect(rows[1]).toMatchObject({ direction: "Received", type: "Reply", verdict: "Clear status", aiNote: "clear", target: "84, unit not stated, FOR, payment terms asked" });
});
