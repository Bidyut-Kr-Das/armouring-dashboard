// Replies read from Evolution's RabbitMQ queue (readReplies): only messages sent after the ask, from its phone, each judged once.
import { expect, it } from "vitest";
process.env.TZ = "UTC"; // PGlite reads TIMESTAMP back as local time; Prisma and Vercel read it as UTC
import { PGlite } from "@electric-sql/pglite";
import type { Db } from "../../lib/tender/sql";
import { readReplies, runFollowups } from "../../lib/tender/followup";
import type { MessagesClient } from "../../lib/tender/mail-extract";
import { schemaSql } from "./_schema";

const rec = (id: string, jid: string, text: string, at: string, fromMe = false) => ({ event: "messages.upsert", instance: "reminder-bot",
  data: { key: { id, remoteJid: jid, fromMe }, message: { conversation: text }, messageTimestamp: Math.floor(Date.parse(at) / 1000) } });
const queue = (msgs: unknown[]) => async (each: (body: unknown) => Promise<void>) => { for (const m of msgs) await each(m); return msgs.length; };

it("readReplies: the reply after the ask is judged and saved once; older, own and other phones are not", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  await db.query(`INSERT INTO enquiry_followup (id, person, phone, docket, first_sent_at, last_sent_at) VALUES ('a1', 'ASMITA', '919830600932', 'ENQ-1', $1, $1)`, [new Date("2026-12-15T10:00:00Z")]); // as runFollowups writes it
  const judged: string[] = [], saved: string[] = [];
  const client = (() => ({ messages: { parse: async (req: { messages: { content: string }[] }) => {
    judged.push(req.messages[0].content.split("\n").pop()!);
    return { stop_reason: "end_turn", parsed_output: { verdict: "update", status: "Quotation sent", reverseAuction: null, lostStillScope: null, note: "clear" } };
  } } })) as unknown as () => MessagesClient;
  const d = {
    db, client, now: new Date("2026-12-15T10:20:00Z"),
    save: async (_a: string, docket: string, field: string, value: string) => (saved.push(`${docket} ${field}=${value}`), { success: true }),
    notify: async <T,>() => ({}) as T, // no next docket in this test
  };
  const msgs = [
    rec("m0", "919830600932@s.whatsapp.net", "old message", "2026-12-15T09:59:00Z"),
    rec("m1", "919830600932@s.whatsapp.net", "Quotation sent on 12 Dec, client reviewing", "2026-12-15T10:05:00Z"),
    rec("m2", "919830600932@s.whatsapp.net", "the bot's own", "2026-12-15T10:06:00Z", true),
    rec("m3", "919999999999@s.whatsapp.net", "someone else", "2026-12-15T10:07:00Z"),
    rec("m4", "120363431318894759@g.us", "a group", "2026-12-15T10:08:00Z"),
  ];
  const out = await readReplies(d, queue(msgs));
  expect(out.answered).toHaveLength(1);
  expect(judged).toEqual(["Quotation sent on 12 Dec, client reviewing"]);
  expect(saved).toEqual(["ENQ-1 status=Quotation sent on 12 Dec, client reviewing"]); // their words, not the judge's "Quotation sent"
  const row = (await db.query(`SELECT state, reply_text, reply_message_id FROM enquiry_followup WHERE id = 'a1'`)).rows[0];
  expect(row).toEqual({ state: "answered", reply_text: "Quotation sent on 12 Dec, client reviewing", reply_message_id: "m1" });
  expect((await readReplies(d, queue([rec("m5", "919830600932@s.whatsapp.net", "another", "2026-12-15T10:30:00Z")]))).answered).toEqual([]); // ask answered: nothing waits for it
});

it("a 'no response' reply is saved to Status, the next docket goes at once, the parked one comes back next morning; the second goes to the manager", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  const sent = new Date("2026-12-15T10:00:00Z"); // 3:30 pm India time
  await db.query(`INSERT INTO tender_assignee (name, phone) VALUES ('ASMITA', '919830600932')`);
  await db.query(`INSERT INTO enquiry_followup (id, person, phone, docket, first_sent_at, last_sent_at) VALUES ('a1', 'ASMITA', '919830600932', 'ENQ-1', $1, $1)`, [sent]);
  await db.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "allocatedTo", "partyName") VALUES ('t1', now(), 'ENQ-1', 'ASMITA', 'ACME'), ('t2', now(), 'ENQ-2', 'ASMITA', 'BETA')`);
  await db.query(`UPDATE "SmartsheetTender" SET "quotationNumber" = 'Q-' || "docketNumber"`); // only quoted dockets are asked
  const saved: string[] = [], published: Array<{ to: string; text: string }> = [];
  const client = (() => ({ messages: { parse: async () => ({ stop_reason: "end_turn", parsed_output: { verdict: "no_response", status: "NR", reverseAuction: null, lostStillScope: null, note: "client not reached" } }) } })) as unknown as () => MessagesClient;
  const publish = async (m: { recipient: { to: string }; text: string }) => (published.push({ to: m.recipient.to, text: m.text }), true);
  const save = async (_a: string, docket: string, field: string, value: string) => {
    saved.push(`${docket} ${field}=${value}`);
    await db.query(`UPDATE "SmartsheetTender" SET status = $2 WHERE "docketNumber" = $1`, [docket, value]);
    return { success: true };
  };
  const d = (now: string) => ({ db, client, now: new Date(now), save, notify: async <T,>(fn: (p: typeof publish) => Promise<T>) => fn(publish) });
  const reply = (id: string, at: string) => ({ event: "messages.upsert", data: { key: { id, remoteJid: "919830600932@s.whatsapp.net" }, message: { conversation: "NR, switched off" }, messageTimestamp: Math.floor(Date.parse(at) / 1000) } });
  const once = (m: unknown) => async (each: (b: unknown) => Promise<void>) => (await each(m), 1);
  const asks = async () => (await db.query(`SELECT docket, state, no_response_count FROM enquiry_followup ORDER BY docket`)).rows;

  await readReplies(d("2026-12-15T10:05:00Z") as never, once(reply("r1", "2026-12-15T10:04:00Z")));
  expect(saved).toEqual(["ENQ-1 status=NR, switched off"]); // their words as the latest update
  const parked = (await db.query(`SELECT resend_after FROM enquiry_followup WHERE id = 'a1'`)).rows[0] as { resend_after: Date };
  expect(parked.resend_after.toISOString()).toBe("2026-12-16T03:30:00.000Z"); // 9 am India time
  expect(published.map((p) => p.text.split("\n")[0])).toEqual(["*Follow-up needed: ENQ-2*"]); // the next docket, at once
  expect(await asks()).toEqual([{ docket: "ENQ-1", state: "closed", no_response_count: 1 }, { docket: "ENQ-2", state: "waiting", no_response_count: 0 }]);

  // Not before 9 am; then ENQ-1 comes back ahead of ENQ-2 (which is asked again later).
  await runFollowups({ db, publish, save, now: new Date("2026-12-16T03:00:00Z") });
  expect(published).toHaveLength(2); // ENQ-2 re-sent (20 minutes gone), ENQ-1 still parked
  expect(published[1].text).toMatch(/ENQ-2/);
  await runFollowups({ db, publish, save, now: new Date("2026-12-16T03:31:00Z") });
  expect(published[2].text).toMatch(/^\*Follow-up needed: ENQ-1\*/);
  expect(published[2].text).toMatch(/Last update: "NR, switched off"/);
  expect(await asks()).toEqual([{ docket: "ENQ-1", state: "waiting", no_response_count: 1 }, { docket: "ENQ-2", state: "closed", no_response_count: 0 }]);

  // The same answer again: the manager is told, ENQ-1 is closed for good, and the person moves on to ENQ-2.
  await readReplies(d("2026-12-16T03:40:00Z") as never, once(reply("r2", "2026-12-16T03:35:00Z")));
  expect((await db.query(`SELECT state, no_response_count FROM enquiry_followup WHERE id = 'a1'`)).rows[0]).toEqual({ state: "closed", no_response_count: 2 });
  expect(published.slice(3).map((p) => p.to)).toEqual(["918820044755", "919830600932"]);
  expect(published[3].text).toMatch(/no response from the client twice/);
  expect(published[4].text).toMatch(/ENQ-2/);
  await runFollowups({ db, publish, save, now: new Date("2026-12-17T03:31:00Z") }); // never parked again
  expect(published.slice(5).every((p) => !/ENQ-1/.test(p.text))).toBe(true);
});

it("a reply that comes just before a re-send of the same docket still answers it", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  await db.query(`INSERT INTO enquiry_followup (id, person, phone, docket, sends, first_sent_at, last_sent_at) VALUES ('a1', 'ASMITA', '919830600932', 'ENQ-1', 2, $1, $2)`, [new Date("2026-12-15T06:41:00Z"), new Date("2026-12-15T06:59:59Z")]);
  const client = (() => ({ messages: { parse: async () => ({ stop_reason: "end_turn", parsed_output: { verdict: "update", status: "Quoted", reverseAuction: null, lostStillScope: null, note: "clear" } }) } })) as unknown as () => MessagesClient;
  const d = { db, client, now: new Date("2026-12-15T07:20:00Z"), save: async () => ({ success: true }), notify: async <T,>() => ({}) as T };
  const out = await readReplies(d, queue([rec("m1", "919830600932@s.whatsapp.net", "Quoted on 10 Dec", "2026-12-15T06:59:30Z")]));
  expect(out.answered).toHaveLength(1);
  expect((await db.query(`SELECT state FROM enquiry_followup WHERE id = 'a1'`)).rows[0]).toEqual({ state: "answered" });
});

it("no reply: the same docket again after 20 minutes, 20 minutes later Puja is told and the next docket goes; no third message (user, 15-Dec-26)", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  await db.query(`INSERT INTO tender_assignee (name, phone) VALUES ('ASMITA', '919830600932')`);
  await db.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "allocatedTo", "partyName") VALUES ('t1', now(), 'ENQ-1', 'ASMITA', 'ACME'), ('t2', now(), 'ENQ-0', 'ASMITA', 'BETA')`);
  await db.query(`UPDATE "SmartsheetTender" SET "quotationNumber" = 'Q-' || "docketNumber"`); // only quoted dockets are asked
  const published: string[] = [];
  const publish = async (m: { recipient: { to: string }; text: string }) => (published.push(`${m.recipient.to} ${m.text.split("\n")[0]}`), true);
  const at = (min: number) => runFollowups({ db, publish, save: async () => ({ success: true }), now: new Date(Date.parse("2026-12-15T10:00:00Z") + min * 60_000) });
  for (const min of [0, 19, 20, 39, 40, 60, 120]) await at(min);
  expect(published).toEqual([
    "919830600932 *Follow-up needed: ENQ-1*", // minute 0
    "919830600932 *Follow-up needed: ENQ-1*", // minute 20
    "918820044755 *Enquiry follow-up: please check*", // minute 40: Puja
    "919830600932 *Follow-up needed: ENQ-0*", // minute 40: the next docket at once
    "919830600932 *Follow-up needed: ENQ-0*", // minute 60: ENQ-0 again (no reply); ENQ-1 is not asked again
    "918820044755 *Enquiry follow-up: please check*", // minute 120: ENQ-0 told too; nothing left to ask
  ]);
});
