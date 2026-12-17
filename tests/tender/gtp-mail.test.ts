// The final GTP mail (lib/tender/gtp-mail.ts) on PGlite. The PDF maker and n8n are fakes: no mail leaves. Made-up rows only.
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import type { Db } from "../../lib/tender/sql.ts";
import { draftGtpMail, MailRefused, sendFinalGtp, sendViaN8n, type GtpMailOut } from "../../lib/tender/gtp-mail.ts";
import { addItem, createEnquiry } from "../../lib/tender/enquiry-write.ts";
import { schemaSql } from "./_schema.ts";

const tech = { email: "tech@example.com", role: "technical" };
const PDF = Buffer.from("%PDF-made-up");
let pg: PGlite, db: Db, docket: string;
let mails: GtpMailOut[], made: number;
const deps = {
  generate: async () => { made++; return { ok: true as const, buffer: PDF, version: 2, filename: "X_v2.pdf" }; },
  send: async (m: GtpMailOut) => { mails.push(m); return "msg-1"; },
};
const form = { recordId: "d1", runId: "r1", to: "a@example.com; b@example.com", cc: "", subject: "GTP", message: "Dear Sir", attachmentName: "GTP - 1 - Cable.pdf" };
const rows = async () => (await pg.query(`SELECT "stage", "version", "sentTo", "byUser", "messageId", "fileName", "pdf" FROM gtp_mail`)).rows as Record<string, unknown>[];

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(schemaSql() + `;CREATE TABLE IF NOT EXISTS users (name text, email text);`);
  db = pg as unknown as Db;
  docket = (await createEnquiry(db, { party_name: "Alpha EPC", csd_requirement: "Required", gtp_requirement: "Required" }, "mail-ingest")).docketNo;
  await addItem(db, docket, { party_item_name: "Cable A", propose_erp_item: "Cable A@CBL001", qty: 3, unit: "KM" }, "mail-ingest");
  await addItem(db, docket, { party_item_name: "Cable B", propose_erp_item: "Cable B@CBL002", qty: 3, unit: "KM" }, "mail-ingest");
}, 120_000);
beforeEach(async () => {
  mails = []; made = 0;
  await pg.exec(`DELETE FROM gtp_docket; INSERT INTO gtp_docket ("id", "docketNumber", "updatedAt") VALUES ('d1', '${docket}', now());
    INSERT INTO gtp_auto_run ("id", "recordId", "status", "result", "createdAt") VALUES ('r1', 'd1', 'done', '{"items":[{"erpCode":"CBL001"}]}', (now() AT TIME ZONE 'UTC') - interval '1 hour');`);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("the draft names only what the PDF holds: the GTP of the items in the newest draft, no CSD", async () => {
  const m = (await draftGtpMail(db, docket, "", "d1"))!;
  expect(m).toMatchObject({ runId: "r1", sent: null, to: [] });
  expect([m.subject, m.body, m.attachmentName].join(" ")).not.toMatch(/CSD|Cable B/);
  expect(m.attachmentName).toMatch(/Cable A\.pdf$/);
  expect(m.note).toMatch(/needs the CSD.*1 more item/);
  // an old docket whose lines are not in the app: the draft's own item names
  await pg.exec(`UPDATE gtp_auto_run SET "result" = '{"items":[{"erpCode":"ZZZ","title":"Cable Z"}]}'`);
  expect((await draftGtpMail(db, docket, "", "d1"))!.attachmentName).toMatch(/Cable Z\.pdf$/);
});

it("mails once, keeps the exact PDF, and sends the same GTP again only when asked", async () => {
  expect(await sendFinalGtp(db, tech, form, deps)).toMatchObject({ ok: true, sent: { to: "a@example.com, b@example.com", confirmed: true } });
  expect(mails[0]).toMatchObject({ to: "a@example.com, b@example.com", fileName: "GTP - 1 - Cable.pdf" });
  const [r] = await rows();
  expect(r).toMatchObject({ stage: "client", version: 2, byUser: "tech@example.com", messageId: "msg-1" });
  expect(Buffer.from(r.pdf as Uint8Array).toString()).toBe(PDF.toString());
  expect(await sendFinalGtp(db, tech, form, deps)).toMatchObject({ ok: false, status: 409 });
  expect([mails.length, made]).toEqual([1, 1]);
  expect((await draftGtpMail(db, docket, "", "d1"))!.sent).toMatchObject({ confirmed: true, current: true });
  expect(await sendFinalGtp(db, tech, { ...form, again: true }, deps)).toMatchObject({ ok: true });
  expect(mails.length).toBe(2);
});

it("nothing goes out without the right, an address, a message, or with a draft other than the one shown", async () => {
  expect(await sendFinalGtp(db, null, form, deps)).toMatchObject({ status: 401 });
  expect(await sendFinalGtp(db, { email: "v@example.com", role: "viewer" }, form, deps)).toMatchObject({ status: 403 });
  for (const bad of [{ to: "" }, { to: "not an address" }, { cc: "x@" }, { subject: " " }, { message: "" }]) expect(await sendFinalGtp(db, tech, { ...form, ...bad }, deps)).toMatchObject({ status: 400 });
  expect(await sendFinalGtp(db, tech, { ...form, runId: "r0" }, deps)).toMatchObject({ status: 409 });
  expect([mails.length, made, (await rows()).length]).toEqual([0, 0, 0]);
});

it("refused by n8n: no record. No answer: recorded as unconfirmed, and not sent again by itself", async () => {
  expect(await sendFinalGtp(db, tech, form, { ...deps, send: async () => { throw new MailRefused("no"); } })).toMatchObject({ ok: false, error: "Not sent: no" });
  expect(await rows()).toEqual([]);
  expect(await sendFinalGtp(db, tech, form, { ...deps, send: async () => { throw new Error("timeout"); } })).toMatchObject({ ok: false, status: 502 });
  expect((await draftGtpMail(db, docket, "", "d1"))!.sent).toMatchObject({ confirmed: false, current: true });
  expect(await sendFinalGtp(db, tech, form, deps)).toMatchObject({ status: 409 });
  expect(mails).toEqual([]);
});

it("speaks the n8n workflow's form: key in x-gtp-key, escaped html, the PDF as attachment", async () => {
  vi.stubEnv("GTP_N8N_MAIL_WEBHOOK_URL", "https://n8n.example/hook"); vi.stubEnv("GTP_N8N_MAIL_KEY", "k");
  const answers = [Response.json({ success: true, messageId: "m1" }), Response.json({ success: false, error: "Gmail no" }, { status: 502 }), new Response("gateway", { status: 504 })];
  const fetchFake = vi.fn(async (...args: [string, RequestInit]) => (void args, answers.shift()!));
  vi.stubGlobal("fetch", fetchFake);
  const mail = { to: "a@example.com", cc: "", subject: "S", message: "<b>\nhi", pdf: new Uint8Array(PDF), fileName: "G.pdf" };
  expect(await sendViaN8n(mail)).toBe("m1");
  const init = fetchFake.mock.calls[0][1], body = init.body as FormData;
  expect(init.headers).toEqual({ "x-gtp-key": "k" });
  expect(body.get("html")).toContain("&lt;b&gt;<br>hi");
  expect((body.get("attachment") as File).name).toBe("G.pdf");
  await expect(sendViaN8n(mail)).rejects.toBeInstanceOf(MailRefused);
  await expect(sendViaN8n(mail)).rejects.not.toBeInstanceOf(MailRefused);
});
