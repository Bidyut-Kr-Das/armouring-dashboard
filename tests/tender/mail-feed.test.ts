// One sent mail from the mail app (user, 16-Dec-26): lib/tender/mail-feed.ts.
import { expect, test, vi } from "vitest";
vi.setConfig({ testTimeout: 60_000 });
import { PGlite } from "@electric-sql/pglite";
import * as XLSX from "xlsx";
import { annexMailFiles, feedAuthorized, isMailFile, originalMail, receiveMail, SentMail, toEntry } from "../../lib/tender/mail-feed.ts";
import type { ReadResult } from "../../lib/tender/mail-extract.ts";
import { ingestMail } from "../../lib/tender/mail-ingest.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { schemaSql } from "./_schema.ts";

const FORWARD = `Please log this.

Warm regards,
Puja Agarwal
+91 88200 44755 | puja.agarwal@laserpowerinfra.com

---------- Forwarded message ---------
From: Ravi Kumar <ravi@alpha-epc.com>
Date: Mon, Dec 15, 2026 at 3:33\u202fPM
Subject: Enquiry for 33 kV XLPE cable - Koradi
substation package
To: <puja.agarwal@laserpowerinfra.com>

Dear Madam, please quote 5 km of 33 kV 3C x 300.`;
const xlsx = () => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Item", "Qty"], ["33 kV 3C x 300", 5]]), "BOQ"); return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer; };
const file = (name: string, bytes: Buffer, o: object = {}) => ({ name, content_type: "application/octet-stream", size: bytes.length, inline: false, content_base64: bytes.toString("base64"), ...o });
const mail = (o: object = {}) => SentMail.parse({ mailbox: "puja.agarwal@laserpowerinfra.com", folder: "[Gmail]/Sent Mail", message_id: "a@mail.gmail.com", thread_id: "19b2c3d4e5f60718", in_reply_to: null, from: "puja.agarwal@laserpowerinfra.com",
  to: ["laserentry.one@gmail.com"], cc: [], bcc: [], subject: "Fwd: Enquiry for cable", date: "2026-12-16 15:20:00", body_text: FORWARD, body_html: null, files: [], ...o });

test("only a mail to an entry address is an enquiry", () => {
  expect(toEntry(mail())).toBe(true);
  expect(toEntry(mail({ to: ["x@y.in"], cc: ["Entry <LaserEntryOne@gmail.com>"] }))).toBe(true);
  expect(toEntry(mail({ to: [], bcc: ["enquiry@laserpowerinfra.com"] }))).toBe(true);
  expect(toEntry(mail({ to: ["enquiry@client.com"], cc: ["laserentry.four@gmail.com"] }))).toBe(false);
});

test("the client's own mail inside the forward", () => {
  expect(originalMail(FORWARD)).toEqual({ from: "Ravi Kumar <ravi@alpha-epc.com>", email: "ravi@alpha-epc.com", date: "2026-12-15 15:33:00", subject: "Enquiry for 33 kV XLPE cable - Koradi substation package" });
  // a colleague's forward in between, Outlook's headers, bold and quoted
  const nested = `fyi\n\n---------- Forwarded message ---------\nFrom: Desk <laserentry.four@gmail.com>\nDate: Tue, Dec 16, 2026 at 10:00 AM\nSubject: Fwd: RFQ\nTo: Puja <puja.agarwal@laserpowerinfra.com>\n\n> *From:* Meena <meena@beta.in>\n> *Sent:* 14 December 2026 11:05\n> *To:* sales@laserpowerinfra.com\n> *Subject:* RFQ AAAC\n>\n> Please quote.`;
  expect(originalMail(nested)).toEqual({ from: "Meena <meena@beta.in>", email: "meena@beta.in", date: "2026-12-14 11:05:00", subject: "RFQ AAAC" });
  expect(originalMail("Noted.\n\nOn Tue, Dec 16, 2026 at 3:20 PM Buyer <b@c.in>\nwrote:\n> hi")).toMatchObject({ email: "b@c.in", date: "2026-12-16 15:20:00" });
  expect(originalMail("Please log a tender.\nFrom: Kolkata to Koradi\nRegards, puja.agarwal@laserpowerinfra.com")).toBeNull();
});

test("a wrong or missing key is refused", () => {
  const req = (k?: string) => new Request("http://x", { headers: k ? { "x-api-key": k } : {} });
  vi.stubEnv("ENQUIRY_FEED_API_KEY", "right");
  expect([feedAuthorized(req("right")), feedAuthorized(req("wrong")), feedAuthorized(req())]).toEqual([true, false, false]);
  vi.stubEnv("ENQUIRY_FEED_API_KEY", "");
  expect(feedAuthorized(req("right"))).toBe(false);
  vi.unstubAllEnvs();
});

test("a bad date or no message id is refused, with the field's name", () => {
  const r = SentMail.safeParse({ from: "a@b.in", date: "16/12/2026" });
  expect(r.error?.issues.map((i) => i.path.join(".")).sort()).toEqual(["date", "message_id"]);
});

test("a mail becomes an enquiry once, with its files under the docket; sent again or in parts it only adds", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db, put = vi.fn(async () => {});
  const seen: string[] = [];
  const reading = { mail_type: "new_enquiry", product: "cables_or_conductors", type_confidence: "high", summary: "Alpha asks for cable.", party_company: null, category: "Purchase", category_confidence: "medium", party_enquiry_no: null, due_date: null,
    utility: null, project_name: null, contact_person: null, contact_no: null, gtp_required: null, csd_required: null, drum_drawing_required: null, type_test_required: null, sample_required: null, terms: null, price: null, items: [] };
  const read = async (t: { ocr_text?: string }) => { seen.push(t.ocr_text ?? ""); return { reading, utility: null, dropped: [], truncated: false, model: "m", escalated: false, input_tokens: 0, output_tokens: 0, cost_usd: 0 } as unknown as ReadResult; };
  const send = async (m: SentMail, ai = true) => {
    const r = await receiveMail(db, m, put);
    const run = await ingestMail(db, { today: "2026-12-16", feed: { page: async () => ({ threads: [r.thread], next_since: null, more: false }) }, read: ai ? read : undefined });
    await annexMailFiles(db);
    return { ...r, run };
  };
  const boq = xlsx();
  const first = await send(mail({ files: [file("BOQ, final.xlsx", boq), file("logo.png", Buffer.from("x"), { inline: true, content_type: "image/png" }), file("big.pdf", Buffer.from("x"), { content_base64: null }), file("cut.pdf", Buffer.from("abc"), { size: 9 })] }));
  expect(first).toMatchObject({ original: true, stored: ["BOQ, final.xlsx", "cut.pdf"], noText: ["cut.pdf"], notStored: [{ name: "big.pdf", why: "no content sent" }] });
  expect(first.run).toMatchObject({ created: 1, errors: [] });
  expect(seen[0]).toContain("33 kV 3C x 300,5"); // the AI reads the file's own text
  const enq = (await pg.query(`SELECT docket_no, enquiry_date::text AS d, enquiry_from_email AS f, email_subject AS s FROM enquiry`)).rows as { docket_no: string }[];
  expect(enq).toMatchObject([{ d: "2026-12-15", f: "ravi@alpha-epc.com", s: "Enquiry for 33 kV XLPE cable - Koradi substation package" }]);

  await send(mail({ files: [file("BOQ, final.xlsx", boq)] })); // again
  expect(put).toHaveBeenCalledTimes(2);
  await send(mail({ files: [file("Spec.txt", Buffer.from("IS 7098 part 2"))] })); // the second part
  await send(mail({ message_id: "b@mail.gmail.com", date: "2026-12-16 17:00:00", body_text: "Corrigendum attached.", files: [file("Corr.txt", Buffer.from("Quantity is 6 km"))] }));
  const held = (await pg.query(`SELECT msg_count, body, status, subject, first_from_email AS f, mail_date::date::text AS d FROM enquiry_mail`)).rows as { body: string }[];
  expect(held).toMatchObject([{ msg_count: 2, status: "created", subject: "Enquiry for 33 kV XLPE cable - Koradi substation package", f: "ravi@alpha-epc.com", d: "2026-12-15" }]);
  expect(held[0].body).toContain("Corrigendum attached.");
  expect((await pg.query(`SELECT count(*)::int AS n FROM enquiry`)).rows).toEqual([{ n: 1 }]);
  const files = (await pg.query(`SELECT docket_no, filename, storage_path, source FROM attachment ORDER BY id`)).rows as { storage_path: string }[];
  expect(files.map((f) => ({ ...f, storage_path: isMailFile(f.storage_path) }))).toEqual(["BOQ final.xlsx", "cut.pdf", "Spec.txt", "Corr.txt"].map((filename) => ({ docket_no: enq[0].docket_no, filename, storage_path: true, source: "mail" })));

  // while another server is reading, the mail waits instead of being read twice
  await pg.exec(`UPDATE sync_state SET last_success_at = now() WHERE job = 'mail:reading'`);
  const other = mail({ message_id: "c@x", thread_id: "t2", body_text: FORWARD.replace(/ravi@alpha-epc.com/, "n@new-co.in").replace("33 kV XLPE cable - Koradi", "AAAC Panther - Site Nine") });
  expect((await send(other)).run).toMatchObject({ read: 0, waiting: 1 });
  await pg.exec(`UPDATE sync_state SET last_success_at = now() - interval '7 minutes' WHERE job = 'mail:reading'`);
  expect((await send(other)).run).toMatchObject({ created: 1, waiting: 0 });

  // no client mail inside: never the colleague as the party
  const direct = await send(mail({ message_id: "d@x", thread_id: "t3", subject: "Log tender Site Ten earthwire", body_text: "Please log this tender." }));
  expect(direct).toMatchObject({ original: false, run: { errors: [] } });
  const row = (await pg.query(`SELECT m.status, m.first_from_email AS f, e.party_name AS party, e.enquiry_from_email AS e FROM enquiry_mail m LEFT JOIN enquiry e ON e.docket_no = m.docket_no WHERE m.thread_id = 't3'`)).rows[0];

  expect(JSON.stringify(row)).not.toMatch(/puja/i);
  await pg.close();
});

test("a mail read before its files came, then linked by hand: the files reach the docket", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  const r = await receiveMail(db, mail({ files: [file("GTP format.txt", Buffer.from("IS 7098"))] }), async () => {});
  await ingestMail(db, { today: "2026-12-16", feed: { page: async () => ({ threads: [r.thread], next_since: null, more: false }) } });
  await annexMailFiles(db);
  expect((await pg.query(`SELECT 1 FROM attachment`)).rows).toHaveLength(0); // no docket yet
  await pg.exec(`INSERT INTO enquiry (docket_no) VALUES ('ENQ-1-26-27'); UPDATE enquiry_mail SET status = 'linked', docket_no = 'ENQ-1-26-27'`);
  await annexMailFiles(db);
  await annexMailFiles(db);
  expect((await pg.query(`SELECT docket_no, filename FROM attachment`)).rows).toEqual([{ docket_no: "ENQ-1-26-27", filename: "GTP format.txt" }]);
  await pg.close();
});
