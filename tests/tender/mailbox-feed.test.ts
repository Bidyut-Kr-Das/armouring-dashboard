// Laser's own mailboxes (Puja, 18-Dec-26): a client's RFQ thread in puja.agarwal@laserpowerinfra.com is linked to its docket, its
// files put on that docket; a thread that matches nothing waits and makes no enquiry. Gmail is a fake; PGlite with the migrations.
import { expect, test, vi } from "vitest";
vi.setConfig({ testTimeout: 60_000 });
import { PGlite } from "@electric-sql/pglite";
import type { Mail } from "../../lib/mail/gmail.ts";
import { ingestMail } from "../../lib/tender/mail-ingest.ts";
import { annexMailFiles } from "../../lib/tender/mail-feed.ts";
import { asSentMail, mailboxConfig, mailboxFeed, person } from "../../lib/tender/mailbox-feed.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { schemaSql } from "./_schema.ts";

const at = (s: string) => new Date(`${s}+05:30`);
const MAILS: Record<string, Mail> = {
  m1: { gmailId: "m1", threadId: "t1", receivedAt: at("2026-12-02T15:56:00"), sender: "Naveen Kumar <naveen.kumar6@grinfra.com>", to: "Touhid Sk <enquiry@laserpowerinfra.com>",
    cc: "Puneet Sethi <puneet.s@grinfra.com>", subject: "RFQ_Purchase || AACSR Moose Conductor under BRIJ & KRPA", text: "Dear Sir, we require AACSR Moose conductor. Price Basis FIRM.",
    files: [{ name: "Technical Spec AACSR.txt", mimeType: "text/plain", size: 20, data: Buffer.from("AACSR Moose 54/7/3.53 spec") }] },
  m2: { gmailId: "m2", threadId: "t1", receivedAt: at("2026-12-04T18:08:00"), sender: "enquiry@laserpowerinfra.com", to: "naveen.kumar6@grinfra.com", cc: "",
    subject: "RE: RFQ_Purchase || AACSR Moose Conductor under BRIJ & KRPA", text: "Please find our offer.", files: [] },
  m3: { gmailId: "m3", threadId: "t2", receivedAt: at("2026-12-05T10:00:00"), sender: "Someone <x@unknown-party.com>", to: "enquiry@laserpowerinfra.com", cc: "",
    subject: "Requirement of transformers", text: "Please quote.", files: [] },
};
const reader = { list: async () => ["m3", "m2", "m1"], read: async (_: string, id: string) => MAILS[id] } as never;

test("settings: only Laser mailboxes", () => {
  vi.stubEnv("ENQUIRY_MAILBOXES", "Puja.Agarwal@laserpowerinfra.com, laserentry.six@gmail.com");
  expect(mailboxConfig().mailboxes).toEqual(["puja.agarwal@laserpowerinfra.com"]);
  vi.unstubAllEnvs();
  expect(person("Naveen Kumar <naveen.kumar6@grinfra.com>")).toEqual({ name: "Naveen Kumar", email: "naveen.kumar6@grinfra.com" });
  const m = asSentMail("t1", [MAILS.m1, MAILS.m2]);
  expect([m.thread_id, m.from, m.date, m.files.length]).toEqual(["gmail:t1", MAILS.m1.sender, "2026-12-02 15:56:00", 1]);
});

test("links the RFQ thread to its docket with its file; an unknown thread only waits", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db: Db = { query: (text, params) => pg.query(text, params) as never };
  await pg.query(`INSERT INTO enquiry (docket_no, party_name, enquiry_from_email, email_subject, enquiry_date) VALUES
    ('ENQ-22325-25-26', 'G.R.INFRAPROJECTS LTD.', 'naveen.kumar6@grinfra.com', 'RFQ_Purchase || AACSR Moose Conductor under BRIJ & KRPA', '2026-12-02')`);
  const stored: string[] = [];
  const feed = mailboxFeed(db, async (path) => { stored.push(path); }, { mailboxes: ["puja.agarwal@laserpowerinfra.com"], query: "q", firstDays: 30 }, reader);
  const res = await ingestMail(db, { feed, today: "2026-12-18", job: "mail:mailboxes" });
  expect([res.linked, res.waiting, res.created]).toEqual([1, 1, 0]);
  await annexMailFiles(db);
  const rows = (await pg.query<Record<string, unknown>>(`SELECT thread_id, status, docket_no, msg_count, first_from_email FROM enquiry_mail ORDER BY thread_id`)).rows;
  expect(rows).toEqual([
    { thread_id: "gmail:t1", status: "linked", docket_no: "ENQ-22325-25-26", msg_count: 2, first_from_email: "naveen.kumar6@grinfra.com" },
    { thread_id: "gmail:t2", status: "new", docket_no: null, msg_count: 1, first_from_email: "x@unknown-party.com" },
  ]);
  expect((await pg.query(`SELECT filename FROM attachment WHERE docket_no = 'ENQ-22325-25-26'`)).rows).toEqual([{ filename: "Technical Spec AACSR.txt" }]);
  expect(stored).toHaveLength(1);
  expect((await pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM enquiry`)).rows[0].n).toBe(1);
  // a second run of the same mails stores nothing new
  await ingestMail(db, { feed, today: "2026-12-18", job: "mail:mailboxes" });
  expect(stored).toHaveLength(1);
});
