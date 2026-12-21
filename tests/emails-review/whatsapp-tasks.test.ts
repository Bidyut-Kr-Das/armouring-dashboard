import { afterEach, describe, expect, it } from "vitest";
import { EMAILS_REVIEW_TABLES } from "../../lib/tables/defs-emails-review.ts";
import { isPuja, logTaskReply, logToPuja, readPersonal, TO_PUJA } from "../../lib/tender/whatsapp-log.ts";

const stub = () => {
  const calls: { text: string; params: unknown[] }[] = [];
  return { calls, db: { query: async (text: string, params: unknown[] = []) => (calls.push({ text, params }), { rows: [] }) } };
};
const msg = (from: string, text = "ok", messageId: string | null = "m1") => ({ from, text, messageId });

afterEach(() => delete process.env.FOLLOWUP_ESCALATE_TO);

describe("WhatsApp Tasks: Puja's number", () => {
  it("knows her number however it is written", () => {
    expect([isPuja("918820044755"), isPuja("+91 88200 44755"), isPuja("8820044755"), isPuja("919674755238"), isPuja("")]).toEqual([true, true, true, false, false]);
  });
  it("keeps her answer as a received row, once per message id", async () => {
    const { db, calls } = stub();
    await logTaskReply(db, msg("918820044755", "approved"));
    expect(calls[0].text).toContain("ON CONFLICT (message_id) DO NOTHING");
    expect(calls[0].params.slice(1, 4)).toEqual(["918820044755", "approved", "m1"]);
  });
  it("keeps what others send to her number, marked as such, and skips her own number", async () => {
    const { db, calls } = stub();
    await logToPuja(db, msg("919830012345", "rate bhej do"));
    expect(calls[0].params[4]).toBe(TO_PUJA);
    const { db: db2, calls: calls2 } = stub();
    const n = await readPersonal(db2, async (each) => (await each(1), await each(2), 2), (b) => (b === 1 ? msg("919830012345") : msg("918820044755")));
    expect([n, calls2.length]).toEqual([2, 1]);
  });
});

describe("WhatsApp Tasks: the table", () => {
  it("is admin-only and offers the log, the reply and the status", () => {
    const def = EMAILS_REVIEW_TABLES["emails-whatsapp"];
    expect(def.roles).toEqual(["admin"]);
    expect(def.columns.map((c) => c.key)).toEqual(expect.arrayContaining(["direction", "task", "text", "status", "reply", "repliedAt", "person", "phone"]));
  });
});
