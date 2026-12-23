// The daily WhatsApp about orders with no contract booked (user, 23-Dec-26). Values are made up.
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import { BOOKING_TITLE, remindBookings } from "../../lib/tender/booking.ts";
import { parseInbound } from "../../lib/tender/followup.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { schemaSql } from "./_schema.ts";

it("goes once a day from 10 am to the two who book; one the queue refused is tried again; nothing when nothing is pending", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  await pg.exec(`CREATE TABLE IF NOT EXISTS settings (key text PRIMARY KEY, value jsonb NOT NULL, description text, updated_by text, updated_at timestamptz NOT NULL DEFAULT now())`);
  const db = pg as unknown as Db;
  await pg.query(`DELETE FROM tender_assignee`);
  await pg.query(`INSERT INTO tender_assignee (name, phone) VALUES ('AKASH', '919800000001'), ('TASHMITA', '919800000002'), ('RITWICK', '919800000003')`);
  const out: { to: string; text: string }[] = [];
  let up = true;
  const publish = async (m: { recipient: { to: string }; text: string }) => (up && out.push({ to: m.recipient.to, text: m.text }), up);
  const at = (t: string) => remindBookings({ db, publish: publish as never, now: new Date(t) });

  expect(await at("2026-12-24T05:00:00Z")).toMatchObject({ pending: 0, sent: [] });
  await pg.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "partyName", "accountHolder", "quotationNumber", status) VALUES ('1', now(), 'ENQ-1', 'BETA', 'HOLDER', 'Q1', '(YES) ORDER PLACED TO US')`);
  expect((await at("2026-12-24T04:00:00Z")).sent).toEqual([]); // 9:30 am
  up = false;
  expect((await at("2026-12-24T05:00:00Z")).failed).toEqual(["TASHMITA", "AKASH"]);
  up = true;
  expect((await at("2026-12-24T05:20:00Z")).sent).toEqual(["TASHMITA", "AKASH"]);
  expect((await at("2026-12-24T05:40:00Z")).sent).toEqual([]);
  expect((await at("2026-12-25T05:00:00Z")).sent).toEqual(["TASHMITA", "AKASH"]);
  expect(out.map((m) => m.to)).toEqual(["919800000002", "919800000001", "919800000002", "919800000001"]);
  expect(out[0].text).toContain(`${BOOKING_TITLE}: 1*\nHi TASHMITA, `);
  expect(out[0].text).toContain("1. ENQ-1, BETA, quotation Q1. Account holder: HOLDER\n");

  // a WhatsApp Reply to this list is not taken for the Status of the docket they are being asked about
  const reply = (quoted: string) => parseInbound({ event: "messages.upsert", data: { key: { id: "x", remoteJid: "919800000001@s.whatsapp.net" }, message: { extendedTextMessage: { text: "ok will book", contextInfo: { quotedMessage: { conversation: quoted } } } } } });
  expect(reply(out[0].text)).toBeNull();
  expect(reply("something else")).toMatchObject({ text: "ok will book" });
  await pg.close();
});
