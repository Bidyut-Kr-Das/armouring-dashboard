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

it("follow-up: one docket per person with a field still empty, Purchase first then oldest; signed link; send run", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  await db.query(`INSERT INTO enquiry (docket_no, enquiry_date, enquiry_category) VALUES
    ('ENQ-1', '2026-11-01', 'Tender'), ('ENQ-2', '2026-12-05', 'Purchase'), ('ENQ-3', '2026-12-01', 'Purchase'), ('ENQ-4', '2026-10-01', 'Purchase')`);
  await db.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "allocatedTo", status, "partyName", "contactNo") VALUES
    ('a', now(), 'ENQ-1', 'PRITIKANA, TASHMITA', NULL, 'Old Tender Co', NULL),
    ('b', now(), 'ENQ-2', 'PRITIKANA', NULL, 'New Buyer', NULL),
    ('c', now(), 'ENQ-3', 'Pritikana', 'quoted', 'ABC Ltd', ' '),
    ('d', now(), 'ENQ-4', 'PRITIKANA', 'quoted', 'Done Co', '98300')`);
  // ENQ-4 (the oldest Purchase) has every field: not asked. Lost / Still Scope is not needed once a contract exists.
  await db.query(`UPDATE "SmartsheetTender" SET "emailId" = 'a@b.c', "emailSubjectLine" = 'RFQ', "reverseAuctionApplicable" = 'no', "contractNo" = 'C-1' WHERE "docketNumber" = 'ENQ-4'`);
  await db.query(`INSERT INTO tender_assignee (name, phone) VALUES ('PRITIKANA', '+91 98300-00000'), ('TASHMITA', NULL) ON CONFLICT (name) DO UPDATE SET phone = excluded.phone`);

  const { buildFollowupText, followupMessages, readFollowups, sendFollowups, signFollowup, verifyFollowup } = await import("../../lib/tender/allocation-reminder");
  const picks = await readFollowups(db);
  expect(picks.find((p) => p.name === "PRITIKANA")).toEqual({ name: "PRITIKANA", docket: "ENQ-3", category: "Purchase", party: "ABC Ltd", dateLabel: "01 Dec 2026", missing: "Contact No, Email Id, Email Subject Line, Reverse Auction, Lost / Still Scope", more: 2 });
  expect(picks.find((p) => p.name === "TASHMITA")).toMatchObject({ docket: "ENQ-1", more: 0 });
  expect(buildFollowupText(picks.find((p) => p.name === "PRITIKANA")!, "https://x/f")).toBe(
    "*Follow-up needed: ENQ-3 (Purchase)*\nHi PRITIKANA, party: ABC Ltd, enquiry date: 01 Dec 2026.\n" +
      "Still to fill: Contact No, Email Id, Email Subject Line, Reverse Auction, Lost / Still Scope.\nPlease fill all the fields here:\nhttps://x/f\n\n2 more pending after this one.",
  );

  const token = signFollowup("ENQ-3", "PRITIKANA", "s3cret", 1000);
  expect(verifyFollowup(token, "s3cret", 2000)).toEqual({ docket: "ENQ-3", name: "PRITIKANA" });
  expect(verifyFollowup(token, "other", 2000)).toBeNull();
  expect(verifyFollowup(token, undefined, 2000)).toBeNull();
  expect(verifyFollowup(token, "s3cret", 1000 + 8 * 86_400_000)).toBeNull(); // past the week
  expect(verifyFollowup(signFollowup("ENQ-9", "PRITIKANA", "s3cret", 1000).split(".")[0] + "." + token.split(".")[1], "s3cret", 2000)).toBeNull(); // another docket, this signature
  expect(verifyFollowup("junk", "s3cret")).toBeNull();

  const sent: unknown[] = [];
  const run = await sendFollowups(await followupMessages(db, (f) => `L/${f.docket}`), async (p) => (sent.push(p), true));
  expect(run).toEqual({ people: 2, sent: ["PRITIKANA: ENQ-3"], failed: [], noPhone: ["TASHMITA"] });
  expect(sent).toEqual([expect.objectContaining({ version: 1, notification_platform: "whatsapp", type: "whatsapp_text", recipient: { to: "919830000000" }, text: expect.stringContaining("L/ENQ-3") })]);
});
