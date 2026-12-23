// Replies read from Evolution's RabbitMQ queue (readReplies): only messages sent after the ask, from its phone, each judged once.
import { expect, it } from "vitest";
process.env.TZ = "UTC"; // PGlite reads TIMESTAMP back as local time; Prisma and Vercel read it as UTC
import { PGlite } from "@electric-sql/pglite";
import type { Db } from "../../lib/tender/sql";
import { COULD_NOT_JUDGE, readReplies, pickUpdates, rejudge, runFollowups, splitByDocket, statusCallBacks, writtenCallBack, callBackTime } from "../../lib/tender/followup";
import type { MessagesClient } from "../../lib/tender/mail-extract";
import { logSent } from "../../lib/tender/whatsapp-log";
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
    return { stop_reason: "end_turn", parsed_output: { verdict: "update", status: "Quotation sent", reverseAuction: null, lostStillScope: null, noContact: false, callBackAt: null, note: "clear" } };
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
  // the WhatsApp log: the judged reply with the model's reading, nobody else's message
  expect((await db.query(`SELECT person, docket, text, message_id, ok, result, verdict, ai_status, ai_note FROM whatsapp_log`)).rows).toEqual([
    { person: "ASMITA", docket: "ENQ-1", text: "Quotation sent on 12 Dec, client reviewing", message_id: "m1", ok: true, result: "Saved as the docket's Status", verdict: "update", ai_status: "Quotation sent", ai_note: "clear" }]);
  expect((await readReplies(d, queue([rec("m5", "919830600932@s.whatsapp.net", "another", "2026-12-15T10:30:00Z")]))).answered).toEqual([]); // ask answered: nothing waits for it
});

it.each(["NR", "no answer"])("a 'no response' reply is saved to Status, the next docket goes at once, the parked one comes back next day after it; then %s goes to the manager", async (second) => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  const sent = new Date("2026-12-15T10:00:00Z"); // 3:30 pm India time
  await db.query(`INSERT INTO tender_assignee (name, phone) VALUES ('ASMITA', '919830600932')`);
  await db.query(`INSERT INTO enquiry_followup (id, person, phone, docket, first_sent_at, last_sent_at) VALUES ('a1', 'ASMITA', '919830600932', 'ENQ-1', $1, $1)`, [sent]);
  await db.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "allocatedTo", "partyName") VALUES ('t1', now(), 'ENQ-1', 'ASMITA', 'ACME'), ('t2', now(), 'ENQ-2', 'ASMITA', 'BETA')`);
  await db.query(`UPDATE "SmartsheetTender" SET "quotationNumber" = 'Q-' || "docketNumber"`); // only quoted dockets are asked
  const saved: string[] = [], published: Array<{ to: string; text: string }> = [];
  const client = (() => ({ messages: { parse: async () => ({ stop_reason: "end_turn", parsed_output: { verdict: "no_response", status: "NR", reverseAuction: null, lostStillScope: null, noContact: false, callBackAt: null, note: "client not reached" } }) } })) as unknown as () => MessagesClient;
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

  // Nothing before 10 am. Then ENQ-2, still unanswered, is finished first: ENQ-1 does not take its place (user, 16-Dec-26).
  const run = (now: string) => runFollowups({ db, publish, save, now: new Date(now) });
  await run("2026-12-16T04:29:00Z"); // 9:59 am
  expect(published).toHaveLength(1);
  await run("2026-12-16T04:30:00Z"); // 10:00 am: ENQ-2 a second time
  expect(published.slice(1).map((p) => p.text.split("\n")[0])).toEqual(["*Follow-up needed: ENQ-2*"]);
  await run("2026-12-16T04:50:00Z"); // 10:20: no reply to ENQ-2: the manager is told, ENQ-2 goes on, marked escalated
  expect(published.slice(2).map((p) => p.text.split("\n")[0])).toEqual(["*Enquiry follow-up: please check*", "*ESCALATED TO YOUR MANAGER*"]);
  const fill = (docket: string) => db.query(`UPDATE "SmartsheetTender" SET status = 'Quoted' WHERE "docketNumber" = $1`, [docket]);
  await fill("ENQ-2"); // its Status is filled on the dashboard: over, and now ENQ-1 comes back
  await run("2026-12-16T04:51:00Z");
  expect(published.slice(4).map((p) => p.text.split("\n")[0])).toEqual(["*Follow-up needed: ENQ-1*"]);
  expect(published[4].text).toMatch(/Last update: "NR, switched off"/);
  expect(await asks()).toEqual([{ docket: "ENQ-1", state: "waiting", no_response_count: 1 }, { docket: "ENQ-2", state: "closed", no_response_count: 0 }]);

  if (second === "NR") {
    // The same answer again: the manager is told and ENQ-1 is closed for good.
    await readReplies(d("2026-12-16T05:00:00Z") as never, once(reply("r2", "2026-12-16T04:55:00Z")));
    expect((await db.query(`SELECT state, no_response_count FROM enquiry_followup WHERE id = 'a1'`)).rows[0]).toEqual({ state: "closed", no_response_count: 2 });
    expect(published.slice(5).map((p) => p.to)).toEqual(["918820044755"]);
    expect(published[5].text).toMatch(/no response from the client twice/);
  } else {
    await run("2026-12-16T05:10:00Z"); // no answer: ENQ-1 again
    await run("2026-12-16T05:30:00Z"); // still none: the manager is told
    expect(published.slice(5).map((p) => p.text.split("\n")[0])).toEqual(["*Follow-up needed: ENQ-1*", "*Enquiry follow-up: please check*", "*ESCALATED TO YOUR MANAGER*"]);
    await fill("ENQ-1");
  }
  const n = published.length;
  for (const t of ["2026-12-16T05:50:00Z", "2026-12-16T06:10:00Z", "2026-12-17T04:30:00Z"]) await run(t); // never comes back again
  expect(published).toHaveLength(n);
});

it("a reply that comes just before a re-send of the same docket still answers it", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  await db.query(`INSERT INTO enquiry_followup (id, person, phone, docket, sends, first_sent_at, last_sent_at) VALUES ('a1', 'ASMITA', '919830600932', 'ENQ-1', 2, $1, $2)`, [new Date("2026-12-15T06:41:00Z"), new Date("2026-12-15T06:59:59Z")]);
  const client = (() => ({ messages: { parse: async () => ({ stop_reason: "end_turn", parsed_output: { verdict: "update", status: "Quoted", reverseAuction: null, lostStillScope: null, noContact: false, callBackAt: null, note: "clear" } }) } })) as unknown as () => MessagesClient;
  const d = { db, client, now: new Date("2026-12-15T07:20:00Z"), save: async () => ({ success: true }), notify: async <T,>() => ({}) as T };
  const out = await readReplies(d, queue([rec("m1", "919830600932@s.whatsapp.net", "Quoted on 10 Dec", "2026-12-15T06:59:30Z")]));
  expect(out.answered).toHaveLength(1);
  expect((await db.query(`SELECT state FROM enquiry_followup WHERE id = 'a1'`)).rows[0]).toEqual({ state: "answered" });
});

it("no reply: the same docket again after 20 minutes, 20 minutes later Puja is told once and it goes on every 20 minutes, marked escalated, until answered (user, 16-Dec-26)", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  await db.query(`INSERT INTO tender_assignee (name, phone) VALUES ('ASMITA', '919830600932')`);
  await db.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "allocatedTo", "partyName") VALUES ('t1', now(), 'ENQ-1', 'ASMITA', 'ACME'), ('t2', now(), 'ENQ-0', 'ASMITA', 'BETA')`);
  await db.query(`UPDATE "SmartsheetTender" SET "quotationNumber" = 'Q-' || "docketNumber"`); // only quoted dockets are asked
  const published: string[] = [];
  let last = "";
  const publish = async (m: { recipient: { to: string }; text: string }) => (last = m.text, published.push(`${m.recipient.to} ${m.text.split("\n")[0]}`), true);
  const at = (min: number) => runFollowups({ db, publish, save: async () => ({ success: true }), now: new Date(Date.parse("2026-12-15T10:00:00Z") + min * 60_000) });
  // a run seconds early still sends; one only 10 minutes later does not; minute 40 first with the queue down: neither is told
  for (const min of [0, 10, 19.9, 30]) await at(min);
  await runFollowups({ db, publish: async () => false, save: async () => ({ success: true }), now: new Date(Date.parse("2026-12-15T10:40:00Z")) });
  for (const min of [40, 50, 60, 80]) await at(min);
  expect(published).toEqual([
    "919830600932 *Follow-up needed: ENQ-1*", // minute 0
    "919830600932 *Follow-up needed: ENQ-1*", // minute 20
    "918820044755 *Enquiry follow-up: please check*", // minute 40: Puja
    "919830600932 *ESCALATED TO YOUR MANAGER*", // minutes 40, 60, 80: the same docket
    "919830600932 *ESCALATED TO YOUR MANAGER*",
    "919830600932 *ESCALATED TO YOUR MANAGER*",
  ]);
  expect(last).toMatch(/escalated to your manager because you did not respond[^]*\n\*Follow-up needed: ENQ-1\*\nHi ASMITA/);
  // a Reply to the escalated message still finds its docket, and the next docket goes at once, unmarked
  const client = (() => ({ messages: { parse: async () => ({ stop_reason: "end_turn", parsed_output: { verdict: "update", status: "Quoted", reverseAuction: null, lostStillScope: null, noContact: false, callBackAt: null, note: "clear" } }) } })) as unknown as () => MessagesClient;
  const save = async (_a: string, docket: string, _f: string, value: string) => (await db.query(`UPDATE "SmartsheetTender" SET status = $2 WHERE "docketNumber" = $1`, [docket, value]), { success: true });
  const answer = rec("m1", "919830600932@s.whatsapp.net", "Quoted", "2026-12-15T11:25:00Z");
  Object.assign(answer.data, { contextInfo: { quotedMessage: { conversation: last } } });
  await readReplies({ db, client, save, now: new Date("2026-12-15T11:40:00Z"), notify: async <T,>(fn: (p: typeof publish) => Promise<T>) => fn(publish) }, queue([answer]));
  expect((await db.query(`SELECT docket, state FROM enquiry_followup ORDER BY docket`)).rows).toEqual([{ docket: "ENQ-0", state: "waiting" }, { docket: "ENQ-1", state: "answered" }]);
  expect(published.slice(6)).toEqual(["919830600932 *Follow-up needed: ENQ-0*"]);
});

it("no reply is missed: a late answer goes to the docket it quotes, the current docket stays, and a failed save is read again (user, 16-Dec-26)", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  const ask = (id: string, docket: string, state: string, at: string) => db.query(
    `INSERT INTO enquiry_followup (id, person, phone, docket, state, first_sent_at, last_sent_at) VALUES ($1, 'ASMITA', '919830600932', $2, $3, $4, $4)`, [id, docket, state, new Date(at)]);
  await ask("a1", "ENQ-1-25-26", "closed", "2026-12-16T05:00:00Z");
  await ask("a2", "ENQ-2-25-26", "waiting", "2026-12-16T05:40:00Z");
  const client = (() => ({ messages: { parse: async () => ({ stop_reason: "end_turn", parsed_output: { verdict: "update", status: "x", reverseAuction: null, lostStillScope: null, noContact: false, callBackAt: null, note: "clear" } }) } })) as unknown as () => MessagesClient;
  const saved: string[] = [];
  let down = true;
  const d = {
    db, client, now: new Date("2026-12-16T05:50:00Z"), notify: async <T,>() => ({}) as T,
    save: async (_a: string, docket: string, _f: string, value: string) => { if (down) throw new Error("database down"); saved.push(`${docket}: ${value}`); return { success: true }; },
  };
  const late = rec("m1", "919830600932@s.whatsapp.net", "Order lost on price", "2026-12-16T05:45:00Z");
  Object.assign(late.data, { contextInfo: { quotedMessage: { conversation: "*Follow-up needed: ENQ-1-25-26 (Purchase)*\nHi ASMITA" } } });
  await expect(readReplies(d, queue([late]))).rejects.toThrow("database down");
  down = false;
  await readReplies(d, queue([late, late])); // sent again: saved now, once
  expect(saved).toEqual(["ENQ-1-25-26: Order lost on price"]);
  expect((await db.query(`SELECT id, state FROM enquiry_followup ORDER BY id`)).rows).toEqual([{ id: "a1", state: "answered" }, { id: "a2", state: "waiting" }]);
  await readReplies(d, queue([rec("m2", "919830600932@s.whatsapp.net", "Quoted", "2026-12-16T05:46:00Z")])); // no quote: the waiting one
  expect(saved[1]).toBe("ENQ-2-25-26: Quoted");
});

it("'ok' / 'will check' is a reply: saved to Status, told to Puja with the reply, the docket is answered; after a real answer it does not replace it (user, 16-Dec-26)", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  await db.query(`INSERT INTO enquiry_followup (id, person, phone, docket, first_sent_at, last_sent_at) VALUES ('a1', 'ASMITA', '919830600932', 'ENQ-1-25-26', $1, $1)`, [new Date("2026-12-16T05:00:00Z")]);
  await db.query(`INSERT INTO tender_assignee (name, phone) VALUES ('ASMITA', '919830600932')`);
  await db.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "allocatedTo", "partyName", "quotationNumber", status) VALUES ('t1', now(), 'ENQ-1-25-26', 'ASMITA', 'ACME', 'Q-1', 'will check'), ('t2', now(), 'ENQ-2-25-26', 'ASMITA', 'BETA', 'Q-2', NULL)`);
  const client = (() => ({ messages: { parse: async () => ({ stop_reason: "end_turn", parsed_output: { verdict: "no_reply", status: null, reverseAuction: null, lostStillScope: null, noContact: false, callBackAt: null, note: "acknowledged" } }) } })) as unknown as () => MessagesClient;
  const saved: string[] = [];
  const published: Array<{ to: string; text: string }> = [];
  const publish = async (m: { recipient: { to: string }; text: string }) => (published.push({ to: m.recipient.to, text: m.text }), true);
  const d = { db, client, now: new Date("2026-12-16T05:50:00Z"), notify: async <T,>(fn: (p: typeof publish) => Promise<T>) => fn(publish), save: async (_a: string, docket: string, f: string, value: string) => (saved.push(`${docket} ${f}=${value}`), { success: true }) };
  await readReplies(d, queue([rec("m1", "919830600932@s.whatsapp.net", "will check", "2026-12-16T05:10:00Z")]));
  expect(saved).toEqual(["ENQ-1-25-26 status=will check"]);
  expect(published.map((p) => p.to)).toEqual(["918820044755", "919830600932"]); // Puja, then the next docket at once
  expect(published[0].text).toMatch(/will check/);
  expect(published[1].text).toMatch(/ENQ-2-25-26/);
  expect((await db.query(`SELECT state FROM enquiry_followup WHERE id = 'a1'`)).rows).toEqual([{ state: "answered" }]);
  const thanks = rec("m2", "919830600932@s.whatsapp.net", "thanks", "2026-12-16T05:12:00Z");
  Object.assign(thanks.data, { contextInfo: { quotedMessage: { conversation: "*Follow-up needed: ENQ-1-25-26 (Purchase)*" } } });
  await readReplies(d, queue([thanks]));
  expect(saved).toHaveLength(1);
  expect(published).toHaveLength(2); // nor is Puja told of it
});

it("'contact no not available' is put to Puja as a question and never sent to the person again, even when judged 'no response' (user, 16-Dec-26)", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  await db.query(`INSERT INTO enquiry_followup (id, person, phone, docket, first_sent_at, last_sent_at) VALUES ('a1', 'ASMITA', '919830600932', 'ENQ-1-25-26', $1, $1)`, [new Date("2026-12-16T05:00:00Z")]);
  await db.query(`INSERT INTO tender_assignee (name, phone) VALUES ('ASMITA', '919830600932')`);
  await db.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "allocatedTo", "partyName", "quotationNumber") VALUES ('t1', now(), 'ENQ-1-25-26', 'ASMITA', 'ACME', 'Q-1')`);
  const client = (() => ({ messages: { parse: async () => ({ stop_reason: "end_turn", parsed_output: { verdict: "no_response", status: "x", reverseAuction: null, lostStillScope: null, noContact: true, callBackAt: null, note: "no number" } }) } })) as unknown as () => MessagesClient;
  const published: Array<{ to: string; text: string }> = [];
  const publish = async (m: { recipient: { to: string }; text: string }) => (published.push({ to: m.recipient.to, text: m.text }), true);
  const save = async (_a: string, docket: string, _f: string, value: string) => (await db.query(`UPDATE "SmartsheetTender" SET status = $2 WHERE "docketNumber" = $1`, [docket, value]), { success: true });
  await readReplies({ db, client, save, now: new Date("2026-12-16T05:50:00Z"), notify: async <T,>(fn: (p: typeof publish) => Promise<T>) => fn(publish) }, queue([rec("m1", "919830600932@s.whatsapp.net", "CONTACT NO NOT AVAILABLE", "2026-12-16T05:10:00Z")]));
  await runFollowups({ db, publish, save, now: new Date("2026-12-17T06:00:00Z") }); // next day
  expect(published.map((p) => p.to)).toEqual(["918820044755"]);
  expect(published[0].text).toMatch(/What should be done[^]*ENQ-1-25-26[^]*CONTACT NO NOT AVAILABLE/);
});

it("the WhatsApp log keeps each message sent, and never stops a send", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  await db.query(`INSERT INTO tender_assignee (name, phone) VALUES ('ASMITA', '98306 00932')`);
  const m = (id: string, to: string, text: string) => ({ id, version: 1 as const, notification_platform: "whatsapp" as const, type: "whatsapp_text" as const, sender: "reminder_engine" as const, recipient: { to }, text });
  await logSent(db, m("s1", "919830600932", "*Follow-up needed: ENQ-21945-25-26*"), true, "918820044755");
  await logSent(db, m("s2", "918820044755", "ENQ-1-25-26 and ENQ-2-25-26"), false, "918820044755");
  expect((await db.query(`SELECT person, docket, ok FROM whatsapp_log ORDER BY id`)).rows).toEqual([{ person: "ASMITA", docket: "ENQ-21945-25-26", ok: true }, { person: "Manager", docket: null, ok: false }]);
  await db.query("DROP TABLE whatsapp_log");
  await expect(logSent(db, m("s3", "1", "x"), true, "2")).resolves.toBeUndefined();
});

it("a reply naming a day and time parks the docket till that hour; then it is asked before the others; a reply with no new time clears it (user, 17-Dec-26)", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  await db.query(`INSERT INTO tender_assignee (name, phone) VALUES ('ASMITA', '919830600932')`);
  await db.query(`INSERT INTO enquiry_followup (id, person, phone, docket, first_sent_at, last_sent_at) VALUES ('a1', 'ASMITA', '919830600932', 'ENQ-1', $1, $1)`, [new Date("2026-12-17T05:00:00Z")]);
  await db.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "allocatedTo", "quotationNumber") VALUES
    ('t1', now(), 'ENQ-1', 'ASMITA', 'Q1'), ('t2', now(), 'ENQ-2', 'ASMITA', 'Q2'), ('t3', now(), 'ENQ-3', 'ASMITA', 'Q3')`);
  const published: string[] = [];
  const client = (() => ({ messages: { parse: async (req: { messages: { content: string }[] }) => {
    const call = /call back/i.test(req.messages[0].content);
    return { stop_reason: "end_turn", parsed_output: { verdict: call ? "no_response" : "update", status: "x", reverseAuction: null, lostStillScope: null, noContact: false, callBackAt: call ? "2026-12-21 15" : null, note: "" } };
  } } })) as unknown as () => MessagesClient;
  const publish = async (m: { text: string }) => (published.push(m.text.split("\n")[0]), true);
  const save = async (_a: string, docket: string, _f: string, value: string) => (await db.query(`UPDATE "SmartsheetTender" SET status = $2 WHERE "docketNumber" = $1`, [docket, value]), { success: true });
  const d = (now: string) => ({ db, client, now: new Date(now), save, notify: async <T,>(fn: (p: typeof publish) => Promise<T>) => fn(publish) });
  const say = (id: string, text: string, at: string) => async (each: (b: unknown) => Promise<void>) => (await each({ event: "messages.upsert", data: { key: { id, remoteJid: "919830600932@s.whatsapp.net" }, message: { conversation: text }, messageTimestamp: Math.floor(Date.parse(at) / 1000) } }), 1);
  const row = async (docket: string) => (await db.query(`SELECT state, call_back_at, no_response_count FROM enquiry_followup WHERE docket = $1 ORDER BY first_sent_at DESC LIMIT 1`, [docket])).rows[0] as { state: string; call_back_at: Date | null; no_response_count: number };

  // "call back monday 21st dec 3 pm": Status = their words, parked till 3 pm India time, not a "no response"; the next docket goes now.
  await readReplies(d("2026-12-17T05:10:00Z") as never, say("r1", "call back monday 21st dec 3 pm", "2026-12-17T05:09:00Z"));
  expect(await row("ENQ-1")).toEqual({ state: "closed", call_back_at: new Date("2026-12-21T09:30:00Z"), no_response_count: 0 });
  expect(published).toEqual(["*Follow-up needed: ENQ-3*"]);
  // ENQ-3 answered before the hour: the next is ENQ-2, not ENQ-1.
  await readReplies(d("2026-12-21T09:00:00Z") as never, say("r2", "quoted", "2026-12-21T08:59:00Z"));
  expect(published.slice(1)).toEqual(["*Follow-up needed: ENQ-2*"]);
  await db.query(`UPDATE "SmartsheetTender" SET status = NULL WHERE "docketNumber" = 'ENQ-3'`); // pending again, so ENQ-1 has a rival
  // ENQ-2 answered after 3 pm: ENQ-1's call-back is due and goes first, ahead of ENQ-3 (higher in the usual order).
  await readReplies(d("2026-12-21T09:40:00Z") as never, say("r3", "order received", "2026-12-21T09:39:00Z"));
  expect(published.slice(2)).toEqual(["*Follow-up needed: ENQ-1*"]);
  // A reply naming no new time: saved, the call-back cleared; ENQ-3 next.
  await readReplies(d("2026-12-21T09:50:00Z") as never, say("r4", "client reviewing the offer", "2026-12-21T09:49:00Z"));
  expect(await row("ENQ-1")).toMatchObject({ state: "answered", call_back_at: null });
  expect(published.slice(3)).toEqual(["*Follow-up needed: ENQ-3*"]);
});

it("a newer enquiry with a quotation number goes at once, before an unanswered older one, which comes back after it; a call-back keeps its turn until the manager is told (user, 17-Dec-26)", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  await db.query(`INSERT INTO tender_assignee (name, phone) VALUES ('ASMITA', '919830600932')`);
  await db.query(`INSERT INTO enquiry (docket_no, enquiry_date) VALUES ('ENQ-1', '2026-12-10'), ('ENQ-2', '2026-12-16'), ('ENQ-3', '2026-12-18')`);
  await db.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "allocatedTo", "quotationNumber") VALUES
    ('t1', now(), 'ENQ-1', 'ASMITA', 'Q1'), ('t2', now(), 'ENQ-2', 'ASMITA', NULL), ('t3', now(), 'ENQ-3', 'ASMITA', NULL)`);
  const sent: string[] = [];
  const run = async (now: string) => {
    sent.length = 0;
    await runFollowups({ db, now: new Date(now), save: async () => ({ success: true }), publish: async (m) => (m.recipient.to === "919830600932" && sent.push(m.text.match(/ENQ-\d/)![0]), true) });
    return [...sent];
  };
  const quote = (docket: string) => db.query(`UPDATE "SmartsheetTender" SET "quotationNumber" = 'Q' WHERE "docketNumber" = $1`, [docket]);
  const status = (docket: string, v: string) => db.query(`UPDATE "SmartsheetTender" SET status = $2 WHERE "docketNumber" = $1`, [docket, v]);

  expect(await run("2026-12-17T05:00:00Z")).toEqual(["ENQ-1"]); // ENQ-2 is newer but has no quotation number yet
  await quote("ENQ-2");
  expect(await run("2026-12-17T05:20:00Z")).toEqual(["ENQ-2"]);
  await status("ENQ-2", "done");
  expect(await run("2026-12-17T05:40:00Z")).toEqual(["ENQ-1"]); // back in its turn

  // ENQ-1 is a call-back due now: the newer ENQ-3 waits while it goes twice; then the manager is told, ENQ-3 goes and ENQ-1 is not brought back.
  await db.query(`UPDATE enquiry_followup SET state = 'closed', reply_text = 'call back', call_back_at = $1, resend_after = $1 WHERE docket = 'ENQ-1' AND state = 'waiting'`, [new Date("2026-12-17T06:00:00Z")]);
  await status("ENQ-1", "call back");
  await quote("ENQ-3");
  expect(await run("2026-12-17T06:00:00Z")).toEqual(["ENQ-1"]);
  expect(await run("2026-12-17T06:20:00Z")).toEqual(["ENQ-1"]);
  expect(await run("2026-12-17T06:40:00Z")).toEqual(["ENQ-3"]);
  expect(await run("2026-12-17T07:00:00Z")).toEqual(["ENQ-3"]);
});

it("an enquiry allocated to two people goes to one of them; the other gets another one, and is not asked about it until the first has replied (user, 17-Dec-26)", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  await db.query(`INSERT INTO tender_assignee (name, phone) VALUES ('ASMITA', '919830600932'), ('BINA', '919830600933')`);
  await db.query(`INSERT INTO enquiry (docket_no, enquiry_date) VALUES ('ENQ-1', '2026-12-10'), ('ENQ-2', '2026-12-16'), ('ENQ-3', '2026-12-18')`);
  // CHITRA has no phone: she must not keep ENQ-2 from the others
  await db.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "allocatedTo", "quotationNumber") VALUES
    ('t1', now(), 'ENQ-1', 'ASMITA, BINA', 'Q1'), ('t2', now(), 'ENQ-2', 'CHITRA, ASMITA, BINA', 'Q2'), ('t3', now(), 'ENQ-3', 'ASMITA', NULL)`);
  const sent: string[] = [];
  const run = async (now: string) => {
    sent.length = 0;
    await runFollowups({ db, now: new Date(now), save: async () => ({ success: true }), publish: async (m) => (m.text.startsWith("*Follow-up needed") || m.text.startsWith("*ESCALATED") ? sent.push(`${m.text.match(/Hi (\w+)/)![1]} ${m.text.match(/ENQ-\d/)![0]}`) : 0, true) });
    return [...sent].sort();
  };
  const one = await run("2026-12-17T05:00:00Z");
  expect(one).toHaveLength(2);
  expect(new Set(one.map((s) => s.split(" ")[1])).size).toBe(2); // never the same docket to both
  const [a, b] = ["ENQ-2", "ENQ-1"].map((d) => one.find((s) => s.endsWith(d))!.split(" ")[0]);
  for (const t of ["05:20", "05:40", "06:00"]) expect(await run(`2026-12-17T${t}:00Z`)).toEqual(one); // no reply: each is asked their own again, not the other's

  // A newer one takes ASMITA's turn: the docket she has not answered still does not go to BINA.
  await db.query(`UPDATE "SmartsheetTender" SET "quotationNumber" = 'Q3' WHERE "docketNumber" = 'ENQ-3'`);
  const other = a === "ASMITA" ? "ENQ-1" : "ENQ-2";
  expect(await run("2026-12-17T06:20:00Z")).toEqual(["ASMITA ENQ-3", `BINA ${other}`]);
  await db.query(`UPDATE "SmartsheetTender" SET status = 'done' WHERE "docketNumber" = $1`, [other]); // BINA replied to hers
  expect(await run("2026-12-17T06:40:00Z")).toEqual(["ASMITA ENQ-3"]); // nothing free for BINA
  // Taken off ASMITA: it is BINA's to answer.
  const hers = other === "ENQ-1" ? "ENQ-2" : "ENQ-1";
  await db.query(`UPDATE "SmartsheetTender" SET "allocatedTo" = 'BINA' WHERE "docketNumber" = $1`, [hers]);
  expect(await run("2026-12-17T07:00:00Z")).toEqual(["ASMITA ENQ-3", `BINA ${hers}`]);
  expect([a, b].sort()).toEqual(["ASMITA", "BINA"]);
});

it("Laser Tender: an ask already open is closed and never sent again, and a late reply to it is not told to the manager (Puja, 21-Dec-26)", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  await db.query(`INSERT INTO tender_assignee (name, phone) VALUES ('ASMITA', '919830600932')`);
  await db.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "allocatedTo", "partyName", "quotationNumber", "tenderPurchase") VALUES ('t1', now(), 'ENQ-9', 'ASMITA', 'A UTILITY', 'Q-9', ' laser  tender ')`);
  await db.query(`INSERT INTO enquiry_followup (id, person, phone, docket, sends, first_sent_at, last_sent_at) VALUES ('a1', 'ASMITA', '919830600932', 'ENQ-9', 2, $1, $1)`, [new Date("2026-12-21T05:00:00Z")]);
  const published: string[] = [];
  const publish = async (m: { text: string }) => (published.push(m.text), true);
  const now = new Date("2026-12-21T06:00:00Z");
  await runFollowups({ db, publish, save: async () => ({ success: true }), now });
  expect(published).toEqual([]);
  expect((await db.query(`SELECT state, escalated_at FROM enquiry_followup`)).rows).toEqual([{ state: "closed", escalated_at: null }]);
  const client = (() => ({ messages: { parse: async () => ({ stop_reason: "end_turn", parsed_output: { verdict: "issue", status: "pending", reverseAuction: null, lostStillScope: null, noContact: false, callBackAt: null, note: "pending" } }) } })) as unknown as () => MessagesClient;
  const late = rec("m1", "919830600932@s.whatsapp.net", "still pending", "2026-12-21T06:05:00Z");
  Object.assign(late.data, { contextInfo: { quotedMessage: { conversation: "*Follow-up needed: ENQ-9 (Laser Tender)*\nHi ASMITA" } } });
  await readReplies({ db, client, now, save: async () => ({ success: true }), notify: async <T,>(fn: (p: never) => Promise<T>) => fn(publish as never) }, queue([late]));
  expect(published).toEqual([]);
});

it("a call-back comes at its hour although the Status was edited meanwhile; a reply the judge could not read is read again and its call-back kept (user, 22-Dec-26)", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  await db.query(`INSERT INTO tender_assignee (name, phone) VALUES ('ASMITA', '919830600932')`);
  await db.query(`INSERT INTO enquiry_followup (id, person, phone, docket, first_sent_at, last_sent_at) VALUES ('a1', 'ASMITA', '919830600932', 'ENQ-1', $1, $1)`, [new Date("2026-12-17T05:00:00Z")]);
  await db.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "allocatedTo", "quotationNumber") VALUES ('t1', now(), 'ENQ-1', 'ASMITA', 'Q1')`);
  // an earlier ask of the same docket, dropped unanswered: the call-back named later still comes
  await db.query(`INSERT INTO enquiry_followup (id, person, phone, docket, sends, first_sent_at, last_sent_at, state, escalation_note) VALUES ('a0', 'ASMITA', '919830600932', 'ENQ-1', 2, $1, $1, 'closed', 'no reply after 2 messages')`, [new Date("2026-12-15T05:00:00Z")]);
  let credit = false;
  const today: string[] = [];
  const client = (() => ({ messages: { parse: async (req: { messages: { content: string }[] }) => {
    if (!credit) throw new Error("Your credit balance is too low");
    today.push(req.messages[0].content.split("\n")[0]);
    return { stop_reason: "end_turn", parsed_output: { verdict: "update", status: "x", reverseAuction: null, lostStillScope: null, noContact: false, callBackAt: "2026-12-19 10", note: "call back" } };
  } } })) as unknown as () => MessagesClient;
  const sent: string[] = [];
  const publish = async (m: { recipient: { to: string }; text: string }) => (m.recipient.to === "919830600932" && sent.push(m.text.split("\n").slice(0, 3).join(" | ")), true);
  const save = async (_a: string, docket: string, _f: string, value: string) => (await db.query(`UPDATE "SmartsheetTender" SET status = $2 WHERE "docketNumber" = $1`, [docket, value]), { success: true });
  const row = async () => (await db.query(`SELECT state, call_back_at, verdict_note FROM enquiry_followup WHERE id = 'a1'`)).rows[0];

  // No credit: the reply is saved as the Status, unread; no call-back.
  await readReplies({ db, client, now: new Date("2026-12-17T05:10:00Z"), save, notify: async <T,>(fn: (p: typeof publish) => Promise<T>) => fn(publish) } as never,
    async (each) => (await each({ event: "messages.upsert", data: { key: { id: "r1", remoteJid: "919830600932@s.whatsapp.net" }, message: { conversation: "CALL BACK 19.12.206" }, messageTimestamp: Math.floor(Date.parse("2026-12-17T05:09:00Z") / 1000) } }), 1));
  expect(await row()).toEqual({ state: "answered", call_back_at: null, verdict_note: COULD_NOT_JUDGE });
  expect(await rejudge({ db, client })).toEqual([]); // still no credit: left as it is
  // Credit again: read as on the day it came, parked till 19-Dec 10 am India time.
  credit = true;
  expect(await rejudge({ db, client })).toEqual(["ENQ-1"]);
  expect(today).toEqual(["Today in India: Thu 2026-12-17, 10:00."]);
  expect(await row()).toEqual({ state: "closed", call_back_at: new Date("2026-12-19T04:30:00Z"), verdict_note: "call back" });
  expect(await rejudge({ db, client })).toEqual([]); // once

  // The typo in the Status corrected by hand: the call-back still comes, asked with the Status as it stands.
  await db.query(`UPDATE "SmartsheetTender" SET status = 'CALL BACK 19.12.2026' WHERE "docketNumber" = 'ENQ-1'`);
  const run = (now: string) => runFollowups({ db, now: new Date(now), save, publish: publish as never });
  await run("2026-12-19T04:20:00Z");
  expect(sent).toEqual([]);
  await run("2026-12-19T04:40:00Z");
  expect(sent).toEqual([expect.stringContaining('*Follow-up needed: ENQ-1* | Hi ASMITA, enquiry date: not given. | Last update: "CALL BACK 19.12.2026".')]);
  // Answered on the dashboard instead: over, and it does not come back again.
  await db.query(`UPDATE "SmartsheetTender" SET status = 'order placed' WHERE "docketNumber" = 'ENQ-1'`);
  await run("2026-12-19T05:00:00Z");
  await run("2026-12-19T05:20:00Z");
  expect(sent).toHaveLength(1);
  expect(await row()).toMatchObject({ state: "closed", call_back_at: null });
});

it("a call-back typed into Status is read once and asked at its hour; a changed Status is decided by the judge; Purchase goes before a newer Tender (user, 22-Dec-26)", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  await db.query(`INSERT INTO tender_assignee (name, phone) VALUES ('ASMITA', '919830600932')`);
  await db.query(`INSERT INTO enquiry (docket_no, enquiry_date, enquiry_category) VALUES ('ENQ-1', '2026-12-01', 'Tender'), ('ENQ-2', '2026-12-10', 'Purchase'), ('ENQ-3', '2026-12-18', 'Tender'), ('ENQ-4', '2026-12-02', 'Purchase'), ('ENQ-5', '2026-08-01', 'Purchase'), ('ENQ-6', '2026-12-05', 'Purchase')`);
  await db.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "allocatedTo", "quotationNumber", status) VALUES
    ('t1', now(), 'ENQ-1', 'ASMITA, BINA', 'Q1', 'CALL BACK 23.12.2026'), ('t7', now(), 'ENQ-7', 'BINA', 'Q7', 'he said call back 23.12'), ('t2', now(), 'ENQ-2', 'ASMITA', 'Q2', NULL), ('t3', now(), 'ENQ-3', 'ASMITA', 'Q3', NULL),
    ('t4', now(), 'ENQ-4', 'ASMITA', 'Q4', 'order placed to us'), ('t5', now(), 'ENQ-5', 'ASMITA', 'Q5', 'call back 24/8/2026'), ('t6', now(), 'ENQ-6', 'ASMITA', 'Q6', 'quotation sent')`);
  // ENQ-4: parked by a reply for 23-Dec, its Status changed since to an outcome
  await db.query(`INSERT INTO enquiry_followup (id, person, phone, docket, first_sent_at, last_sent_at, state, reply_text, call_back_at, resend_after) VALUES ('a4', 'ASMITA', '919830600932', 'ENQ-4', $1, $1, 'closed', 'call back 23 dec', $2, $2)`,
    [new Date("2026-12-17T05:00:00Z"), new Date("2026-12-23T04:30:00Z")]);
  // ENQ-7: parked for ASMITA, allocated to BINA since: the call-back is BINA's now
  await db.query(`INSERT INTO enquiry_followup (id, person, phone, docket, first_sent_at, last_sent_at, state, reply_text, call_back_at, resend_after) VALUES ('a7', 'ASMITA', '919830600932', 'ENQ-7', $1, $1, 'closed', 'call back 23.12', $2, $2)`,
    [new Date("2026-12-17T05:00:00Z"), new Date("2026-12-23T04:30:00Z")]);
  const read: string[] = [];
  const client = (() => ({ messages: { parse: async (req: { messages: { content: string }[] }) => {
    const text = req.messages[0].content.split("\n").pop()!;
    read.push(text);
    return { stop_reason: "end_turn", parsed_output: { verdict: "update", status: "x", reverseAuction: null, lostStillScope: null, noContact: false, callBackAt: /23\.12/.test(text) ? "2026-12-23 10" : /24\/8/.test(text) ? "2026-08-24 10" : null, note: "n" } };
  } } })) as unknown as () => MessagesClient;
  const now = new Date("2026-12-22T06:00:00Z");
  expect(await statusCallBacks({ db, client, now })).toEqual(["ENQ-7", "ENQ-1"]);
  expect(read).toEqual(["he said call back 23.12", "order placed to us", "call back 24/8/2026", "CALL BACK 23.12.2026"]); // "quotation sent" names no call: not read
  expect(await statusCallBacks({ db, client, now })).toEqual([]);
  expect(read).toHaveLength(4); // each Status once
  expect((await db.query(`SELECT docket, person, state, sends, call_back_at FROM enquiry_followup ORDER BY docket, person`)).rows).toEqual([
    { docket: "ENQ-1", person: "ASMITA", state: "closed", sends: 0, call_back_at: new Date("2026-12-23T04:30:00Z") },
    { docket: "ENQ-4", person: "ASMITA", state: "closed", sends: 1, call_back_at: null }, // ended by the judge
    { docket: "ENQ-5", person: "ASMITA", state: "closed", sends: 0, call_back_at: null }, // four months old: let go
    { docket: "ENQ-7", person: "ASMITA", state: "closed", sends: 1, call_back_at: null },
    { docket: "ENQ-7", person: "BINA", state: "closed", sends: 0, call_back_at: new Date("2026-12-23T04:30:00Z") },
  ]);
  const sent: string[] = [];
  const run = async (at: string) => {
    sent.length = 0;
    await runFollowups({ db, now: new Date(at), save: async () => ({ success: true }), publish: async (m) => (sent.push(m.text.match(/ENQ-\d/)![0]), true) });
    return [...sent];
  };
  expect(await run("2026-12-22T06:00:00Z")).toEqual(["ENQ-2"]); // Purchase before the newer Tender ENQ-3
  await db.query(`UPDATE "SmartsheetTender" SET status = 'done' WHERE "docketNumber" = 'ENQ-2'`);
  expect(await run("2026-12-23T04:40:00Z")).toEqual(["ENQ-1"]); // the call-back's hour has come: before ENQ-3
});

it("a reply naming dockets saves each update to its own docket, only those allocated to the person (user, 23-Dec-26)", async () => {
  expect(splitByDocket("no docket here")).toEqual({ rest: "no docket here", parts: new Map() });
  expect(splitByDocket("quoted, waiting.\nENQ-2-25-26: order next week\nenq-3-25-26-A, ENQ-4-25-26 - lost")).toEqual({ rest: "quoted, waiting.", parts: new Map([["ENQ-4-25-26", "lost"], ["ENQ-3-25-26-A", "lost"], ["ENQ-2-25-26", "order next week"]]) });
  // lines copied from our own list, remarks added (user, 23-Dec-26): only the remark is the update; a line with none is no update
  expect(splitByDocket("1. ENQ-7-25-26, 14 Dec 2026, quotation LT26D-00067 ; REMARKS : TENDER DATE EXTENDED  29.01.2027  \n2. ENQ-6-25-26, 11 Dec 2026, quotation LQ26Y-01286\n3. ENQ-5-25-26, no date, not quoted yet - CALL BACK 24.12.2026 3PM \n10) ENQ-4-25-26, 05 Nov 2026, quotation LQ26Y-01107, LQ26Y-01108;REMARKS: CALL BACK LATER"))
    .toEqual({ rest: "", parts: new Map([["ENQ-4-25-26", "CALL BACK LATER"], ["ENQ-5-25-26", "CALL BACK 24.12.2026 3PM"], ["ENQ-7-25-26", "TENDER DATE EXTENDED  29.01.2027"]]) });
  expect(splitByDocket("ENQ-1 11 Dec 2026 delivery agreed\nENQ-2: 2 drums").parts).toEqual(new Map([["ENQ-2", "2 drums"], ["ENQ-1", "11 Dec 2026 delivery agreed"]])); // a date of their own stays

  // the small model picks the updates; what is not in the reply (a docket, a reworded update) or no answer falls back to splitByDocket
  const says = (parsed_output: unknown) => (() => ({ messages: { parse: async () => ({ stop_reason: "end_turn", parsed_output }) } })) as unknown as () => MessagesClient;
  const pick = (out: unknown) => pickUpdates(says(out), "both of these extended:\nENQ-2, 11 Dec 2026\nenq-3", "ENQ-1");
  expect(await pick({ asked: null, updates: [{ docket: "ENQ-2", update: "extended" }, { docket: "enq-3", update: "extended" }] })).toEqual({ rest: "", parts: new Map([["ENQ-2", "extended"], ["ENQ-3", "extended"]]) });
  const split = splitByDocket("both of these extended:\nENQ-2, 11 Dec 2026\nenq-3");
  expect(await pick({ asked: null, updates: [{ docket: "ENQ-9", update: "extended" }] })).toEqual(split);
  expect(await pick({ asked: null, updates: [{ docket: "ENQ-2", update: "Tender date is extended" }] })).toEqual(split);
  expect(await pick(null)).toEqual(split);

  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  await db.query(`INSERT INTO enquiry_followup (id, person, phone, docket, first_sent_at, last_sent_at) VALUES ('a1', 'AKASH', '919830600932', 'ENQ-1', $1, $1)`, [new Date("2026-12-15T10:00:00Z")]);
  await db.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "allocatedTo") VALUES ('1', now(), 'ENQ-1', 'AKASH'), ('2', now(), 'ENQ-2', 'Ritwick, Akash'), ('3', now(), 'ENQ-3', 'RITWICK')`);
  const saved: string[] = [], told: string[] = [];
  const client = (() => ({ messages: { parse: async (req: { messages: { content: string }[] }) => ({ stop_reason: "end_turn",
    parsed_output: { verdict: "update", status: "s", reverseAuction: null, lostStillScope: /lost/.test(req.messages[0].content) ? "Lost" : null, noContact: false, callBackAt: null, note: "clear" } }) } })) as unknown as () => MessagesClient;
  const d = { db, client, now: new Date("2026-12-15T10:20:00Z"),
    save: async (a: string, docket: string, field: string, value: string) => (saved.push(`${a}: ${docket} ${field}=${value}`), { success: true }),
    notify: async <T,>(fn: (p: (m: { text: string }) => Promise<boolean>) => Promise<T>) => fn(async (m) => (told.push(m.text.split("\n")[0]), true)) };
  const at = (m: number) => `2026-12-15T10:${m}:00Z`;
  const me = "919830600932@s.whatsapp.net";

  // only other dockets: ENQ-2 (his too) is saved, ENQ-3 (not his) and ENQ-9 (unknown) are not; ENQ-1 is still asked
  await readReplies(d as never, queue([rec("m1", me, "ENQ-2 lost to another party. ENQ-3 order expected, ENQ-9 hold", at(5))]));
  expect(saved).toEqual(["AKASH (WhatsApp reply): ENQ-2 status=lost to another party.", "AKASH (WhatsApp reply): ENQ-2 lostStillScope=Lost"]);
  expect(told).toEqual(["Not saved: ENQ-9, ENQ-3. A reply can update only the enquiries allocated to you; please check the docket number."]);
  expect((await db.query(`SELECT state, reply_text FROM enquiry_followup WHERE id = 'a1'`)).rows[0]).toEqual({ state: "waiting", reply_text: null });

  // the asked docket by its text before the first number, another docket after it
  saved.length = 0;
  await readReplies(d as never, queue([rec("m2", me, "quotation under review\nENQ-2: revised offer sent", at(10))]));
  expect(saved).toEqual(["AKASH (WhatsApp reply): ENQ-2 status=revised offer sent", "AKASH (WhatsApp reply): ENQ-1 status=quotation under review"]);
  expect((await db.query(`SELECT state, reply_text FROM enquiry_followup WHERE id = 'a1'`)).rows[0]).toEqual({ state: "answered", reply_text: "quotation under review" });
  await pg.close();
});

it("the call-back day and time are read from the words when the judge cannot be reached (user, 23-Dec-26)", () => {
  const now = new Date("2026-12-23T06:12:00Z");
  for (const [text, want] of [
    ["CALL BACK 23.12.2026 5 PM", "2026-12-23 17:00"], ["CALL BACK 24.12.2026 3PM FOR TARGET PRICE", "2026-12-24 15:00"], ["call back 24.12.26 4.30 pm", "2026-12-24 16:30"],
    ["no response, call back 27/12   //", "2026-12-27 10:00"], ["not finalising yet, call back 3/01 // asked to call 17dec", "2027-01-03 10:00"], ["call 28th dec, client is taking time // call monday 14th dec", "2026-12-28 10:00"],
    ["will give target rate today evening, call today at 6pm on 23/12. Wants to meet on 1st week of January", "2026-12-23 18:00"], ["call tomorrow 3 pm", "2026-12-24 15:00"],
    ["TENDER DATE EXTENDED 29.01.2027", null], ["ORDER PLACED TO ANOTHER PARTY // CALL BACK 24.12.2026", null], ["CALL BACK LATER", null], ["call back 31.02.2027", null], ["call after 2 days", null],
  ] as const) expect([text, writtenCallBack(text, now)]).toEqual([text, want]);
  expect(writtenCallBack("call tomorrow 3 pm", now, false)).toBeNull(); // the day it was written is not known
  expect(callBackTime("2026-12-24 16:30")).toEqual(new Date("2026-12-24T11:00:00Z"));
});

it("a call-back goes at its hour although another docket is unanswered; that one comes back after it (user, 23-Dec-26)", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  await db.query(`INSERT INTO tender_assignee (name, phone) VALUES ('ASMITA', '919830600932')`);
  await db.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "allocatedTo", "quotationNumber", status) VALUES
    ('t1', now(), 'ENQ-1', 'ASMITA', 'Q1', 'CALL BACK 23.12.2026 5 PM'), ('t2', now(), 'ENQ-2', 'ASMITA', 'Q2', NULL)`);
  const client = (() => ({ messages: { parse: async () => { throw new Error("Your credit balance is too low"); } } })) as unknown as () => MessagesClient;
  const run = async (at: string) => {
    const sent: string[] = [];
    await runFollowups({ db, now: new Date(at), save: async () => ({ success: true }), publish: async (m) => (m.recipient.to === "919830600932" && sent.push(m.text.match(/ENQ-\d/)![0]), true) });
    return sent;
  };
  expect(await statusCallBacks({ db, client, now: new Date("2026-12-23T06:00:00Z") })).toEqual(["ENQ-1"]); // no credit: from the words
  expect(await run("2026-12-23T11:00:00Z")).toEqual(["ENQ-2"]);
  expect(await run("2026-12-23T11:20:00Z")).toEqual(["ENQ-2"]);
  expect(await run("2026-12-23T11:40:00Z")).toEqual(["ENQ-1"]); // 5 pm India time = 11:30Z
  await db.query(`UPDATE "SmartsheetTender" SET status = 'order placed' WHERE "docketNumber" = 'ENQ-1'`);
  expect(await run("2026-12-23T12:00:00Z")).toEqual(["ENQ-2"]);
});

it("a call-back read just now goes in the same run; today's goes before an older one, which returns after it (user, 23-Dec-26)", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  await db.query(`INSERT INTO tender_assignee (name, phone) VALUES ('ASMITA', '919830600932')`);
  await db.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "allocatedTo", "quotationNumber", status) VALUES
    ('t1', now(), 'ENQ-1', 'ASMITA', 'Q1', 'CALL BACK 19.12.2026'), ('t2', now(), 'ENQ-2', 'ASMITA', 'Q2', 'CALL BACK 23.12.2026 5 PM')`);
  const client = (() => ({ messages: { parse: async () => { throw new Error("no credit"); } } })) as unknown as () => MessagesClient;
  const run = async (at: string) => {
    const sent: string[] = [];
    await runFollowups({ db, now: new Date(at), save: async () => ({ success: true }), publish: async (m) => (m.recipient.to === "919830600932" && sent.push(m.text.match(/ENQ-\d/)![0]), true) });
    return sent;
  };
  await statusCallBacks({ db, client, now: new Date("2026-12-23T11:20:00Z") });
  expect(await run("2026-12-23T11:20:00Z")).toEqual(["ENQ-1"]); // same run, no 20 minutes' wait
  expect(await run("2026-12-23T11:40:00Z")).toEqual(["ENQ-2"]); // 5 pm has come
  expect(await run("2026-12-23T12:00:00Z")).toEqual(["ENQ-2"]); // the older one does not take it back
  await db.query(`UPDATE "SmartsheetTender" SET status = 'order placed' WHERE "docketNumber" = 'ENQ-2'`);
  expect(await run("2026-12-23T12:20:00Z")).toEqual(["ENQ-1"]);
});

it("an unread reply read later parks its call-back only while it is still the Status; 'call 21/02' in December is next year (user, 23-Dec-26)", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  await db.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "allocatedTo", "quotationNumber", status) VALUES
    ('t1', now(), 'ENQ-1', 'ASMITA', 'Q1', 'CALL BACK 24.12.2026 3PM'), ('t2', now(), 'ENQ-2', 'ASMITA', 'Q2', 'call 21/02'), ('t3', now(), 'ENQ-3', 'ASMITA', 'Q3', 'call 21.02.2026')`);
  for (const [n, text] of [[1, "CALL BACK 19.12.26"], [2, "call 21/02"], [3, "call 21.02.2026"]] as const)
    await db.query(`INSERT INTO enquiry_followup (id, person, phone, docket, first_sent_at, last_sent_at, state, reply_text, reply_at, verdict_note) VALUES ($1, 'ASMITA', '919830600932', $2, $3, $3, 'answered', $4, $3, $5)`,
      [`a${n}`, `ENQ-${n}`, new Date("2026-12-21T05:00:00Z"), text, COULD_NOT_JUDGE]);
  const client = (() => ({ messages: { parse: async (req: { messages: { content: string }[] }) => ({ stop_reason: "end_turn", parsed_output: { verdict: "update", status: "x", reverseAuction: null, lostStillScope: null, noContact: false,
    callBackAt: /19\.12/.test(req.messages[0].content) ? "2026-12-19 10:00" : "2026-02-21 10:00", note: "n" } }) } })) as unknown as () => MessagesClient;
  expect(await rejudge({ db, client })).toEqual(["ENQ-2", "ENQ-3"]);
  expect((await db.query(`SELECT call_back_at c FROM enquiry_followup ORDER BY id`)).rows.map((r) => (r as { c: Date | null }).c)).toEqual([null, new Date("2027-02-21T04:30:00Z"), new Date("2026-02-21T04:30:00Z")]);
});
