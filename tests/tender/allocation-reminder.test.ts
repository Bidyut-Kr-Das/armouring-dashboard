// laser-tender lib/allocationReminder.test.ts, without the sending: the same dockets, the same texts.
import { expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import type { Db } from "../../lib/tender/sql";
import { buildReminderText, readPendingByPerson, toWhatsAppNumber } from "../../lib/tender/allocation-reminder";
import { schemaSql } from "./_schema";

it("reminder: empty-status dockets per person, split names, grouped by week", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  await db.query(`INSERT INTO enquiry (docket_no, enquiry_date) VALUES
    ('ENQ-10', '2026-12-08'), ('ENQ-9', '2026-12-09'), ('ENQ-2', '2026-12-01'), ('ENQ-5', '2026-12-10'), ('ENQ-7', '2026-12-10')`);
  await db.query(`UPDATE enquiry SET deleted_at = now() WHERE docket_no = 'ENQ-7'`);
  await db.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "allocatedTo", status, "enquiryDate") VALUES
    ('a', now(), 'ENQ-10', 'PRITIKANA', NULL, NULL),
    ('b', now(), 'ENQ-9', 'pritikana, TASHMITA', '  ', NULL),
    ('c', now(), 'ENQ-2', 'PRITIKANA', NULL, NULL),
    ('d', now(), 'ENQ-5', 'PRITIKANA', 'quoted', NULL),
    ('e', now(), 'ENQ-7', 'PRITIKANA', NULL, NULL),
    ('f', now(), 'ENQ-99', 'PRITIKANA', '', 'not a date'),
    ('g', now(), 'ENQ-50', 'ANISH KUKREJA', NULL, '2026-11-30'),
    ('h', now(), 'ENQ-51', NULL, NULL, NULL)`);

  const pending = await readPendingByPerson(db);
  expect([...pending.keys()].sort()).toEqual(["ANISH KUKREJA", "PRITIKANA", "TASHMITA"]);
  expect([...pending.values()].reduce((n, d) => n + d.length, 0)).toBe(6); // PRITIKANA 4, TASHMITA 1, ANISH 1
  expect(pending.get("ANISH KUKREJA")).toEqual([{ docket: "ENQ-50", week: "2026-11-30", weekLabel: "30 Nov 2026" }]);

  const mine = pending.get("PRITIKANA")!;
  expect(buildReminderText("PRITIKANA", mine, 0)).toBe(
    "*Status pending: Week of 07 Dec 2026 (2 dockets)*\nHi PRITIKANA, please update the Status on the dashboard for:\n\n" +
      "ENQ-9\nENQ-10\n\nWeek 1 of 3, 4 dockets pending in all.",
  );
  expect(buildReminderText("TASHMITA", pending.get("TASHMITA")!, 0)).toMatch(/^\*Status pending: Week of 07 Dec 2026 \(1 docket\)\*/);
  // Each later run moves to the next older week, no-date last, then starts over.
  expect([1, 2, 3].map((run) => buildReminderText("PRITIKANA", mine, run).split("\n")[0])).toEqual([
    "*Status pending: Week of 30 Nov 2026 (1 docket)*",
    "*Status pending: No enquiry date (1 docket)*",
    "*Status pending: Week of 07 Dec 2026 (2 dockets)*",
  ]);
  await pg.close();
});

it("phone number normalisation", () => {
  expect(toWhatsAppNumber("+91 98765-43210")).toBe("919876543210");
  expect(toWhatsAppNumber("123")).toBeNull();
  expect(toWhatsAppNumber(null)).toBeNull();
});
