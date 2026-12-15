// Replies read from Evolution's RabbitMQ queue (readReplies): only messages sent after the ask, from its phone, each judged once.
import { expect, it } from "vitest";
process.env.TZ = "UTC"; // PGlite reads TIMESTAMP back as local time; Prisma and Vercel read it as UTC
import { PGlite } from "@electric-sql/pglite";
import type { Db } from "../../lib/tender/sql";
import { readReplies } from "../../lib/tender/followup";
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
