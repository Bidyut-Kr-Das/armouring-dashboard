// laser-tender lib/allocationReminder.test.ts, without the sending: the same dockets, the same texts.
import { describe, expect, it, vi } from "vitest";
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

it("follow-up: one docket per person whose Status is empty, Purchase first, then the latest; signed link; send run", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  await db.query(`INSERT INTO enquiry (docket_no, enquiry_date, enquiry_category) VALUES
    ('ENQ-1', '2026-11-01', 'Tender'), ('ENQ-2', '2026-11-25', 'Purchase'), ('ENQ-3', '2026-12-01', 'Purchase'), ('ENQ-4', '2026-10-01', 'Purchase')`);
  await db.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "allocatedTo", status, "partyName", "contactNo") VALUES
    ('a', now(), 'ENQ-1', 'PRITIKANA, TASHMITA', NULL, 'Old Tender Co', NULL),
    ('b', now(), 'ENQ-2', 'PRITIKANA', NULL, 'New Buyer', NULL),
    ('c', now(), 'ENQ-3', 'Pritikana', '', 'ABC Ltd', NULL),
    ('d', now(), 'ENQ-4', 'PRITIKANA', 'quoted', 'Done Co', NULL)`);
  // ENQ-3 is the latest with no Status. ENQ-4 has a Status: not due, whatever else is empty. ENQ-3: Lost / Still Scope is not asked once a contract exists.
  await db.query(`UPDATE "SmartsheetTender" SET "contractNo" = 'C-1' WHERE "docketNumber" = 'ENQ-3'`);
  // Only dockets with a quotation number are asked (user, 15-Dec-26): ENQ-5 has none, so it is left out and, 2 days after its
  // enquiry date, listed for the manager (noQuotation).
  await db.query(`UPDATE "SmartsheetTender" SET "quotationNumber" = 'Q-' || "docketNumber"`);
  await db.query(`INSERT INTO enquiry (docket_no, enquiry_date, enquiry_category) VALUES ('ENQ-5', '2026-12-10', 'Purchase')`);
  await db.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "allocatedTo", "partyName") VALUES ('e', now(), 'ENQ-5', 'PRITIKANA', 'No Quote Co')`);
  const { noQuotation } = await import("../../lib/tender/allocation-reminder");
  expect(await noQuotation(db, new Date("2026-12-11T12:00:00Z"))).toEqual([]); // 1 day: not yet
  expect(await noQuotation(db, new Date("2026-12-12T12:00:00Z"))).toEqual([{ docket: "ENQ-5", allocated: "PRITIKANA", party: "No Quote Co", date: "2026-12-10" }]);
  await db.query(`INSERT INTO tender_assignee (name, phone) VALUES ('PRITIKANA', '+91 98300-00000'), ('TASHMITA', NULL) ON CONFLICT (name) DO UPDATE SET phone = excluded.phone`);

  const { buildFollowupText, followupMessages, readFollowups, signFollowup, verifyFollowup } = await import("../../lib/tender/allocation-reminder");
  const picks = await readFollowups(db);
  expect(picks.find((p) => p.name === "PRITIKANA")).toEqual({ name: "PRITIKANA", docket: "ENQ-3", category: "Purchase", party: "ABC Ltd", dateLabel: "01 Dec 2026", missing: "Status, Reverse Auction", pending: 4 });
  expect(picks.find((p) => p.name === "TASHMITA")).toMatchObject({ docket: "ENQ-1", pending: 1 });
  // pending = every docket of theirs with no Status, the one without a quotation number and the ones dropped (skip) too: the dashboard's number.
  expect((await readFollowups(db, undefined, new Map([["PRITIKANA", new Set(["ENQ-2"])]]))).find((p) => p.name === "PRITIKANA")).toMatchObject({ docket: "ENQ-3", pending: 4 });
  expect((await readPendingByPerson(db)).get("PRITIKANA")).toHaveLength(4);
  // A newer enquiry goes before the docket already asked, unless that one is held (call-back, next morning) (user, 17-Dec-26).
  const asked = new Map([["PRITIKANA", "ENQ-1"]]);
  expect((await readFollowups(db, asked)).find((p) => p.name === "PRITIKANA")).toMatchObject({ docket: "ENQ-3", pending: 4 });
  expect((await readFollowups(db, asked, undefined, new Set(["PRITIKANA"]))).find((p) => p.name === "PRITIKANA")).toMatchObject({ docket: "ENQ-1", pending: 4 });
  // Purchase before a newer Tender (user, 22-Dec-26); among the others the latest date first, on the same day the higher docket.
  await db.query(`UPDATE enquiry SET enquiry_date = '2026-12-02' WHERE docket_no = 'ENQ-1'`);
  expect((await readFollowups(db)).find((p) => p.name === "PRITIKANA")).toMatchObject({ docket: "ENQ-3" });
  await db.query(`UPDATE enquiry SET enquiry_date = CASE docket_no WHEN 'ENQ-2' THEN date '2026-12-02' ELSE enquiry_date END, enquiry_category = 'Tender' WHERE docket_no IN ('ENQ-2', 'ENQ-3')`);
  expect((await readFollowups(db)).find((p) => p.name === "PRITIKANA")).toMatchObject({ docket: "ENQ-2" });
  await db.query(`UPDATE enquiry SET enquiry_date = CASE docket_no WHEN 'ENQ-1' THEN date '2026-11-01' ELSE date '2026-11-25' END, enquiry_category = CASE docket_no WHEN 'ENQ-1' THEN 'Tender' ELSE 'Purchase' END WHERE docket_no IN ('ENQ-1', 'ENQ-2')`);
  await db.query(`UPDATE enquiry SET enquiry_category = 'Purchase' WHERE docket_no = 'ENQ-3'`);
  expect(buildFollowupText(picks.find((p) => p.name === "PRITIKANA")!)).toBe(
    "*Follow-up needed: ENQ-3 (Purchase)*\nHi PRITIKANA, party: ABC Ltd, enquiry date: 01 Dec 2026.\n" +
      "Still to fill: Status, Reverse Auction.\nPlease reply to this WhatsApp with the current status of this enquiry " +
      "(and Reverse Auction yes / no, Lost / Still Scope, if known).\n\nYour pending follow-ups (enquiries with Status empty): 4.",
  );

  const token = signFollowup("ENQ-3", "PRITIKANA", "s3cret", 1000);
  expect(verifyFollowup(token, "s3cret", 2000)).toEqual({ docket: "ENQ-3", name: "PRITIKANA" });
  expect(verifyFollowup(token, "other", 2000)).toBeNull();
  expect(verifyFollowup(token, undefined, 2000)).toBeNull();
  expect(verifyFollowup(token, "s3cret", 1000 + 8 * 86_400_000)).toBeNull(); // past the week
  expect(verifyFollowup(signFollowup("ENQ-9", "PRITIKANA", "s3cret", 1000).split(".")[0] + "." + token.split(".")[1], "s3cret", 2000)).toBeNull(); // another docket, this signature
  expect(verifyFollowup("junk", "s3cret")).toBeNull();

  const msgs = await followupMessages(db);
  expect(msgs.map((m) => [m.name, m.docket, m.to])).toEqual(expect.arrayContaining([["PRITIKANA", "ENQ-3", "919830000000"], ["TASHMITA", "ENQ-1", null]]));
  expect(msgs.every((m) => !m.text.includes("http"))).toBe(true);
});

it("follow-up: lists the party's other open enquiries with no order, allocated to the person, with the same contact number, of the last 3 months (user, 23-Dec-26)", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T06:00:00Z") });
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  const { followupMessages, readPartyOpen } = await import("../../lib/tender/allocation-reminder");
  const add = async (docket: string, date: string | null, o: { party?: string; q?: string; status?: string; contract?: string; lost?: string; accept?: string; category?: string; app?: string; to?: string; no?: string } = {}) => {
    const party = o.party ?? "Acme Cables Pvt. Ltd";
    await db.query(`INSERT INTO enquiry (docket_no, enquiry_date, enquiry_category, party_name, accept_regret_transfer, smartsheet_docket_no, enquiry_contact_no) VALUES ($1, $2::date, $3, $4, $5, $6, $7)`, [docket, date, o.category ?? "Purchase", party, o.accept ?? "Accept", o.app ?? null, o.no ?? "+91 90000 00001"]);
    await db.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "allocatedTo", "partyName", "quotationNumber", status, "contractNo", "LostStillScope") VALUES ($1, now(), $1, $2, $3, $4, $5, $6, $7)`,
      [docket, o.to ?? "AKASH", party, o.q ?? null, o.status ?? null, o.contract ?? null, o.lost ?? null]);
  };
  await db.query(`INSERT INTO tender_assignee (name, phone) VALUES ('AKASH', '919830000000') ON CONFLICT (name) DO UPDATE SET phone = excluded.phone`);
  await db.query(`INSERT INTO sheet_snapshot (sheet_key, tab_name, row_no, data) VALUES ('TENDER_DUMP', 'CONT DUMP', 1, '{"QUOTATION_NO":"q-won"}'), ('TENDER_DUMP', 'QTN DUMP', 1, '{"QUOTATION_NO":"Q-WON2","CONTRACT_NO":"C2"}'), ('TENDER_DUMP', 'QTN DUMP', 2, '{"QUOTATION_NO":"Q-3","CONTRACT_NO":"0"}')`);
  const mine = async () => (await followupMessages(db)).find((m) => m.name === "AKASH")!;
  await add("ENQ-50", "2026-12-17", { q: "Q-50", no: "9000000001 / 9000000002" });
  await add("ENQ-49", "2026-12-16", { party: "Another Party", to: "RITWICK" });
  expect((await mine()).text).not.toContain("Other open"); // none: the message as before

  await add("ENQ-3", "2026-11-04", { party: "ACME CABLES LIMITED", q: "Q-3", to: "RITWICK" }); // written differently, someone else's
  await add("ENQ-2", "2026-09-24", { no: "+91-9000000002", status: "party will confirm, order not received" });
  await add("ENQ-1", "2026-09-23", { q: "Q-1", contract: "0" });
  await add("ENQ-10", "2026-09-22"); // over 3 months old
  await add("ENQ-11", null);
  await add("ENQ-12", "2026-12-01", { no: "9000000003" }); // another contact of the party
  await add("ENQ-13", "2026-12-01", { no: "NA" });
  await add("ENQ-20", "2026-12-01", { contract: "C-1" });
  await add("ENQ-21", "2026-12-01", { q: "Q-WON" });
  await add("ENQ-22", "2026-12-01", { q: "q-won2" });
  await add("ENQ-23", "2026-12-01", { lost: "Lost" });
  await add("ENQ-24", "2026-12-01", { status: "ENQ CLOSED //" });
  await add("ENQ-25", "2026-12-01", { status: "Regretted by MD sir" });
  await add("ENQ-26", "2026-12-01", { status: "order placed to another party" });
  await add("ENQ-27", "2026-12-01", { accept: "Duplicate" });
  await add("ENQ-28", "2026-12-01", { category: "Laser Tender" });
  await add("ENQ-29", "2026-12-01", { app: "ENQ-3" });
  const m = await mine();
  expect(m.docket).toBe("ENQ-50");
  expect(m.text).toContain("if known).\n\n*Other open enquiries of this party and contact number, last 3 months, no order yet: 2*\n1. ENQ-2, 24 Sep 2026, not quoted yet\n2. ENQ-1, 23 Sep 2026, quotation Q-1\n\n" +
    "Please ask the party about these too. To update one, reply with its docket number and the update. A reply without a docket number is saved for ENQ-50.\n\nYour pending follow-ups");

  for (let i = 0; i < 9; i++) await add(`ENQ-3${i}`, "2026-10-01");
  const long = (await mine()).text;
  expect(long).toContain("no order yet: 11*\n1. ENQ-38, 01 Oct 2026");
  expect(long).toContain("10. ENQ-2, 24 Sep 2026, not quoted yet\n...and 1 more\n");
  expect(long).not.toContain("ENQ-3,"); // RITWICK's: not AKASH's to ask about
  expect(await readPartyOpen(db, [])).toEqual(new Map());
  expect(await readPartyOpen(db, [{ docket: "ENQ-13", name: "AKASH" }])).toEqual(new Map()); // no number in Sales Enquiry 3: none listed
  vi.useRealTimers();
  await pg.close();
});

describe("follow-up call-back time", () => {
  it("reads the judge's India date and hour, 10 am when no hour is given", async () => {
    const { callBackTime } = await import("../../lib/tender/followup.ts");
    expect(callBackTime("2026-12-28 15")?.toISOString()).toBe("2026-12-28T09:30:00.000Z");
    expect(callBackTime("2026-12-28")?.toISOString()).toBe("2026-12-28T04:30:00.000Z");
    expect(callBackTime(null)).toBeNull();
    expect(callBackTime("monday")).toBeNull();
    expect(callBackTime("2026-13-01 10")).toBeNull();
  });
});
