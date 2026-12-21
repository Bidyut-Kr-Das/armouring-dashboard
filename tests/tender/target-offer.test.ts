// A party's target price: the ask, the same offer at today's RM rates, the approval (Puja, 16-Dec-26).
import { beforeEach, expect, test, vi } from "vitest";
process.env.TZ = "UTC";
import { PGlite } from "@electric-sql/pglite";
import * as XLSX from "xlsx";
import type { Db } from "../../lib/tender/sql.ts";
import type { MessagesClient } from "../../lib/tender/mail-extract.ts";
import type { TeamSheet } from "../../lib/tender/costing/team-sheet.ts";
import { readCostingRuns } from "../../lib/tender/costing/run.ts";
import { teamFormatWorkbook } from "../../lib/tender/costing/team-format.ts";
import { parseInbound, askAnswered } from "../../lib/tender/followup.ts";
import { offerView, ratesFromGrid, readTarget, reviseOffer, runTargetOffers, sendOffer, TARGET_HINT } from "../../lib/tender/target-offer.ts";
import { schemaSql } from "./_schema.ts";
vi.setConfig({ testTimeout: 60_000 });

const STATUS = "has received revised quotation, wants to finalise if rate is within 65-67lacs excluding FOR & GST // no response on 15/12/26 // L1 price 58lacs FOR inclusive GST excluded";
const reading = { is_target: true, low: 65, high: 67, unit: "lakh", basis: "order_total", terms: "excluding FOR & GST", asks_payment_terms: false, quote: "wants to finalise if rate is within 65-67lacs" };
const client = (a: object = reading) => ({ messages: { parse: vi.fn(async () => ({ stop_reason: "end_turn", parsed_output: a })) } }) as unknown as MessagesClient;

test("the target is read in rupees; a figure or quote that is not in the note is not a target", async () => {
  expect(TARGET_HINT.test(STATUS.split("//")[0])).toBe(true);
  expect(await readTarget(client(), STATUS)).toMatchObject({ low: 6500000, high: 6700000, basis: "order_total" });
  expect(await readTarget(client({ ...reading, low: 60 }), STATUS)).toBeNull();
  expect(await readTarget(client({ ...reading, quote: "match 65-67lacs please" }), STATUS)).toBeNull();
  expect(await readTarget(client({ ...reading, is_target: false }), STATUS)).toBeNull();
});

const pct = { extra: 0, mfg: 0.12, prof: 0, intt: 0, insp: 0.0025, ttr: 0 };
// ENQ-21975, 3.5C x 300, from the costing team's own sheet of 12-Nov-26
const item = { itemCode: "FA1100006", erpName: "3.5 CORE X 300 SQ. MM. AL/ARD - STRIP (XLPE)", exWorks: 1427960, freight: 0, priceExGst: 1427960, qty: 4, unit: "KMS", drumType: "WOOD", drumPerKm: 50240, rmTotal: 1271784.5, stdLength: 500, pct,
  rms: [{ group: "", name: "Alumimium", rate: 347, kg: 2835 }, { group: "", name: "LT-XLPE", rate: 150, kg: 430 }, { group: "", name: "PVC Type ST-2", rate: 90, kg: 245 }, { group: "", name: "Galvanised Steel Flat Strip", rate: 96.75, kg: 914 }, { group: "", name: "FRLSH PVC Type ST-2", rate: 90, kg: 698 }] };
const sheet: TeamSheet = { tab: "x", baseDate: "2026-11-12", items: [item] };
const rates = (o: Record<string, number>) => new Map(Object.entries(o).map(([k, rate]) => [k, { rate, date: "2026-12-16" }]));

test("only the RM rates are revised: weights, drum and percentages as in the team's sheet", () => {
  const o = reviseOffer(sheet, rates({ aluminium: 316, ltxlpe: 150, pvctypest2: 90, galvanisedsteelflatstrip: 96.75, frlshpvctypest2: 90 }));
  expect(o.items[0].revised).toBe(Math.round((1427960 - 2835 * 31 * 1.12 * 1.0025) / 10) * 10);
  expect(o).toMatchObject({ offeredTotal: 5711840, notes: [], rateDate: "2026-12-16" });
  expect(o.rmTotal).toBeCloseTo((1271784.5 - 2835 * 31) * 4, 0);
  const none = reviseOffer(sheet, rates({}));
  expect([none.revisedTotal, none.notes.length]).toEqual([none.offeredTotal, 5]); // unknown rates are kept and named
});

test("rates straight from the sheet: newest on or before today, blanks carried forward", () => {
  const r = ratesFromGrid([["DATE", "Alumimium", "Copper"], ["14-Dec-2026", "326", "1,186"], ["16-Dec-2026", "316", ""], ["17-Dec-2026", "1", "1"]], "2026-12-16");
  expect([r.get("aluminium"), r.get("copper")]).toEqual([{ rate: 316, date: "2026-12-16" }, { rate: 1186, date: "2026-12-14" }]);
});

/** The team's template as a file. */
function teamFile(): Buffer {
  const wb = XLSX.utils.book_new();
  const head = ["DOCKET NO.", "Base Date", "ITEM CODE", "PROPOSE ERP ITEM NAME", "EX-WORKS (PER KM)", "FREIGHT PER KM", "PRICE INCLUDING FREIGHT (PER KM)", "QTY", "Unit", "TOTAL PRICE OF FULL QTY", ...item.rms.map((r) => r.name), "PROPOSE DRUM TYPE", "DRUM COST PER KM", "TOTAL RM COST", "MFG%", "PROF%", "INTT %", "INSP%"];
  const row = ["ENQ-1", "", item.itemCode, item.erpName, item.exWorks, 0, item.exWorks, 4, "KMS", 1, ...item.rms.map((r) => r.kg), "WOOD", item.drumPerKm, item.rmTotal, 0.12, 0, 0, 0.0025];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head.map(() => ""), head, [...Array(10).fill(""), ...item.rms.map((r) => r.rate)], row, ["TOTAL ="]]), "AUTO CALCULATION SHEET");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
}

const NOW = new Date("2026-12-16T06:45:00Z"); // 12:15 pm India time, a Wednesday
let pg: PGlite, db: Db, out: { to: string; text: string }[];
const deps = (c: MessagesClient = client(), now = NOW) => ({ db, client: () => c, manager: "918820044755", now, download: async () => teamFile(),
  publish: async (m: { recipient: { to: string }; text: string }) => (out.push({ to: m.recipient.to, text: m.text }), true) });
const status = (s: string, at = "2026-12-16T06:27:00Z", actor = "laserentry@x") => db.query(`INSERT INTO audit_log (at, actor, action, table_name, pk, changes) VALUES ($1, $2, 'UPDATE', 'SmartsheetTender', 'ENQ-1', $3::jsonb)`, [at, actor, JSON.stringify({ status: { old: null, new: s } })]);

beforeEach(async () => {
  pg ??= new PGlite();
  await pg.exec("DROP SCHEMA public CASCADE; CREATE SCHEMA public;" + schemaSql());
  db = pg as unknown as Db; out = [];
  await db.query(`INSERT INTO enquiry (docket_no, party_name, quotation_no, quotation_date, enquiry_from_email, email_subject, enquiry_contact_person, account_holder, acc_holder_contact_list) VALUES
    ('ENQ-1', 'ENVIROCARE', 'LQ26Y-01117', '2026-11-12', 'buyer@party.in', 'Fwd: ENQUIRY FOR LT CABLE', 'Mr. A', 'PUJA AGARWAL', 'Puja Agarwal <puja.agarwal@laserpowerinfra.com>')`);
  await db.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "partyName", "allocatedTo") VALUES ('1', now(), 'ENQ-1', 'ENVIROCARE', 'RITWICK, TASHMITA')`);
  await db.query(`DELETE FROM tender_assignee`);
  await db.query(`INSERT INTO tender_assignee (name, phone) VALUES ('RITWICK', '919800000001')`);
  await db.query(`INSERT INTO sheet_snapshot (sheet_key, tab_name, row_no, data) VALUES ('COST_UPLOAD', 'Cost', 1, '{"ENQ Docket No":"ENQ-1","Upload Costing Sheet":"https://drive.google.com/open?id=abc"}')`);
  await db.query(`INSERT INTO rm_rate (rate_date, rm_name, rate, source_tab) VALUES ('2026-12-16', 'Alumimium', 316, 'DAILY RM RATES'), ('2026-12-17', 'Alumimium', 1, 'DAILY RM RATES'), ('2026-12-16', 'LT-XLPE', 136, 'DAILY RM RATES')`);
});

test("a target: the assigned person is asked in English without any cost, Puja gets the figures and the approval link, once", async () => {
  await status(STATUS);
  const r = await runTargetOffers(deps());
  expect(r).toMatchObject({ asked: ["ENQ-1: RITWICK"], offers: ["ENQ-1 rev 1"], failed: [] });
  const [ask, boss] = out;
  expect(ask.to).toBe("919800000001");
  expect(ask.text).toContain("Their target: Rs 65 lakh to Rs 67 lakh (excluding FOR & GST)");
  expect(ask.text).toContain("3.5 CORE X 300 SQ. MM. AL/ARD - STRIP (XLPE): 4 km");
  expect(ask.text).not.toMatch(/RM|approval/);
  expect(boss.to).toBe("918820044755");
  expect(boss.text).toContain("Not reached: TASHMITA");
  expect(boss.text).toContain("/quotation/costing/ENQ-1");
  expect((await runTargetOffers(deps())).asked).toEqual([]);
  await status(`${STATUS} // again`, "2026-12-16T06:40:00Z");
  expect((await runTargetOffers(deps())).asked).toEqual([]); // the same target again
  expect(out).toHaveLength(2);
});

test("the revision opens in the costing team's format with today's rates", async () => {
  await status(STATUS);
  await runTargetOffers(deps());
  const [run] = await readCostingRuns(db, "docket_no", "ENQ-1");
  expect(run.items[0].rm.find((x) => /^alumimium$/i.test(x.rm_name))).toMatchObject({ consumption: "2835", rate: "316" });
  expect((await teamFormatWorkbook(run)).buffer.length).toBeGreaterThan(1000);
});

test("not a target, out of hours: no message", async () => {
  await status(STATUS);
  expect((await runTargetOffers(deps(client({ ...reading, is_target: false })))).asked).toEqual([]);
  await status(STATUS, "2026-12-16T06:42:00Z");
  expect((await runTargetOffers(deps(client(), new Date("2026-12-16T14:00:00Z")))).read).toBe(0);
  expect(out).toEqual([]);
});

// ENQ-21945, 16-Dec-26: the reply to an ordinary follow-up was skipped, and its figure has no unit
const BARE = "HE WANTS REVISED PRICE ALONGWITH PAYMENT TERMS  BY TODAY ; TARGET PRICE 84 (FOR)";
const bare = { is_target: true, low: 84, high: 84, unit: null, basis: null, terms: "FOR", asks_payment_terms: true, quote: "TARGET PRICE 84 (FOR)" };

test("a bare figure is kept as written, also when the AI guesses a unit", async () => {
  for (const unit of [null, "rupees", "lakh"]) expect(await readTarget(client({ ...bare, unit, basis: "order_total" }), BARE)).toMatchObject({ low: 84, high: 84, basis: "other", noUnit: true, paymentTerms: true });
});

test("a target in the reply to an ordinary follow-up: unit and payment terms are asked; the reply to that ask is not a new target", async () => {
  await status(BARE, undefined, "RITWICK (WhatsApp reply)");
  expect(await runTargetOffers(deps(client(bare)))).toMatchObject({ asked: ["ENQ-1: RITWICK"], failed: [] });
  expect(out[0].text).toContain("Their target: 84 (unit not stated) (FOR)");
  expect(out[0].text).toContain("1. Target price: what does 84 mean?");
  expect(out[0].text).toContain("4. Payment terms");
  expect(out[1].text).toContain("They also ask for payment terms");
  expect(out[1].text).not.toMatch(/meets the target|above the target/);
  const answer = "84 lakh total, 30 days credit";
  await db.query(`UPDATE enquiry_followup SET reply_text = $1, reply_at = $2, verdict = 'update', state = 'answered'`, [answer, NOW]);
  await status(answer, "2026-12-16T06:41:00Z", "RITWICK (WhatsApp reply)");
  expect(await runTargetOffers(deps())).toMatchObject({ read: 0, asked: [], replies: ["ENQ-1: RITWICK"] });
});

test("RM not down by 2%: asked all the same, no revised offer", async () => {
  await db.query(`UPDATE rm_rate SET rate = 347 WHERE rm_name = 'Alumimium' AND rate_date = '2026-12-16'`);
  await status(STATUS);
  expect(await runTargetOffers(deps())).toMatchObject({ asked: ["ENQ-1: RITWICK"], offers: [] });
  expect(out[1].text).toContain("RM has not come down enough");
});

test("the person's WhatsApp Reply finds the docket; then the costing is worked out again and Puja is told once", async () => {
  await status(STATUS);
  await runTargetOffers(deps());
  const m = parseInbound({ event: "messages.upsert", data: { key: { id: "m1", remoteJid: "919800000001@s.whatsapp.net" }, message: { extendedTextMessage: { text: "300 sqmm is 2.5 km only", contextInfo: { quotedMessage: { conversation: out[0].text } } } }, messageTimestamp: 1797404400 } });
  const a = await askAnswered(db, m!.from, m!.docket);
  expect(a?.docket).toBe("ENQ-1");
  await db.query(`UPDATE enquiry_followup SET reply_text = $2, reply_at = $3, verdict = 'update', state = 'answered' WHERE id = $1`, [a!.id, m!.text, NOW]);
  expect((await runTargetOffers(deps())).replies).toEqual(["ENQ-1: RITWICK"]);
  expect(out.at(-1)!.text).toContain('RITWICK: "300 sqmm is 2.5 km only"');
  expect((await runTargetOffers(deps())).replies).toEqual([]);
  expect((await db.query(`SELECT count(*)::int AS n FROM costing_run`)).rows[0].n).toBe(1); // same prices: no second revision
});

test("the mail: party in To, account holder in CC, no RM rate in it; sent once, only on the day of its rates", async () => {
  await status(STATUS);
  await runTargetOffers(deps());
  await db.query(`UPDATE costing_run SET created_at = $1`, [NOW]); // made by the database clock: put on the day of the test's rates, or they are stale 5 days later
  const day = (await db.query(`SELECT to_char(created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS d FROM costing_run`)).rows[0].d;
  const v = (await offerView(db, "ENQ-1", day, "p@x.com"))!;
  expect(v).toMatchObject({ revision: 1, today: true, problem: null, sentAt: null });
  expect(v.mail).toMatchObject({ to: "buyer@party.in", cc: "puja.agarwal@laserpowerinfra.com, p@x.com", subject: "Re: ENQUIRY FOR LT CABLE - Revised Offer (Our Ref. LQ26Y-01117)" });
  expect(v.mail!.body).toContain("Puja Agarwal\nLaser Power & Infra Limited");
  expect(v.mail!.body).not.toMatch(/316|65-67|lakh/);
  const send = vi.fn(async () => "id1");
  await expect(sendOffer(db, "ENQ-1", 1, "puja", "2099-01-01", send)).rejects.toThrow(/make it again/);
  await expect(sendOffer(db, "ENQ-1", 2, "puja", day, send)).rejects.toThrow(/has changed/);
  expect(await sendOffer(db, "ENQ-1", 1, "puja", day, send)).toBe("buyer@party.in");
  await expect(sendOffer(db, "ENQ-1", 1, "puja", day, send)).rejects.toThrow(/Already sent/);
  expect(send).toHaveBeenCalledTimes(1);
});
