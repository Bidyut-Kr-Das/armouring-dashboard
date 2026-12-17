// The MD's price-move rule on the enquiries (user, 17-Dec-26), end to end on PGlite: enquiry -> price_quote -> one draft per quotation -> approval.
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, expect, it } from "vitest";
import type { PrismaClient } from "../../lib/generated/prisma/client.ts";
import { approveDraft, DEFAULT_RULES, rejectDraft, runPriceMove, type Mail } from "../../lib/tender/price-move.ts";
import { addNewRates, docketMove, readHolders, setValidity, syncEnquiryQuotes } from "../../lib/tender/price-move-enquiries.ts";
import { schemaSql } from "./_schema.ts";

const T = "2026-12-17";
let pg: PGlite, db: PrismaClient;
const one = async (sql: string) => (await pg.query<Record<string, unknown>>(sql)).rows;
beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(schemaSql());
  const raw = { $queryRawUnsafe: async (s: string, ...p: unknown[]) => (await pg.query(s, p)).rows, $executeRawUnsafe: async (s: string, ...p: unknown[]) => (await pg.query(s, p)).affectedRows ?? 0 };
  db = { ...raw, $transaction: async (fn: (tx: unknown) => Promise<unknown>) => { await pg.exec("BEGIN"); try { const r = await fn(raw); await pg.exec("COMMIT"); return r; } catch (e) { await pg.exec("ROLLBACK"); throw e; } } } as unknown as PrismaClient;
  await pg.exec(`
    CREATE TABLE IF NOT EXISTS users (name text, email text);
    INSERT INTO rm_rate (rate_date, rm_name, rate, source_tab) VALUES ('2026-12-09', 'Alumimium', 300, 'DAILY RM RATES'), ('2026-11-19', 'Alumimium', 300, 'DAILY RM RATES');
    INSERT INTO app_setting (key, value) VALUES ('price_move_cc', 'entry@x.com');
    INSERT INTO enquiry (docket_no, quotation_no, quotation_date, party_name, account_holder, enquiry_from_email, price_basis) VALUES
      ('E1', 'LQ1', '2026-12-10', 'Alpha', 'PUJA AGARWAL', 'Buyer <buyer@alpha.com>', 'Firm'), ('E2', 'LQ2', '2026-11-20', 'Beta', 'SOMEONE NEW', 'entry@laserpowerinfra.com', NULL),
      ('E3', 'LQ3', '2026-12-10', 'Gamma', 'PUJA AGARWAL', 'g@g.com', 'Variable'), ('E4', 'LQ4', '2026-12-10', 'Delta', 'PUJA AGARWAL', 'd@d.com', NULL), ('E5', 'LQ5', '2026-10-01', 'Old', 'PUJA AGARWAL', 'o@o.com', NULL);
    INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "aluminiumPrice") SELECT docket_no, now(), docket_no, 300 FROM enquiry;
    INSERT INTO enquiry_item (id, docket_no, propose_erp_item, mfg_pct, prof_pct) VALUES (1, 'E1', 'Cable A@FA1', 0.2, 0.05), (2, 'E1', 'Cable B@FA2', 0.2, 0), (3, 'E2', 'Cable A@FA1', 0.2, 0), (4, 'E4', 'Cable A@FA1', NULL, NULL);`);
  const snap = (key: string, tab: string, row: number, data: object) => pg.query("INSERT INTO sheet_snapshot (sheet_key, tab_name, row_no, data) VALUES ($1, $2, $3, $4)", [key, tab, row, JSON.stringify(data)]);
  await snap("CIRCULARS", "price list", 2, { "Item Code": "FA1", "Item Name": "Cable A", Alumimium: "1000", XLPE: "50" });
  await snap("CIRCULARS", "price list", 3, { "Item Code": "FA2", "Item Name": "Cable B", Alumimium: "400", "Aluminium Flat Strip": "100" });
  await snap("CIRCULARS", "price list", 4, { "Item Code": "FA3", "Item Name": "Copper cable", Copper: "100" });
  const line = (n: number, q: string, code: string, qty: string, rate: string, um = "KM") => snap("TENDER_DUMP", "QTN DUMP", n, { QUOTATION_NO: q, ITEM_CODE: code, ITEM_NAME: `Item ${code}`, UM: um, QUOTATION_QTY: qty, RATE: rate });
  await line(2, "LQ1", "FA1", "2", "1,000,000"); await line(3, "LQ1", "FA2", "5000", "600", "MTR"); await line(4, "LQ1", "FA3", "1", "900000");
  await line(5, "LQ2", "FA1", "1", "1000000"); await line(6, "LQ3", "FA1", "1", "1"); await line(7, "LQ4", "FA1", "1", "1000000"); await line(8, "LQ5", "FA1", "1", "1");
}, 60_000);

it("covered enquiries enter by themselves; what cannot be calculated is named; a second run adds nothing", async () => {
  expect(await syncEnquiryQuotes(db, T)).toMatchObject({ dockets: 3, lines: 3, added: 3, closed: 0, left: 2 });
  expect(await syncEnquiryQuotes(db, T)).toMatchObject({ added: 0, updated: 3 });
  expect(await one(`SELECT docket_no, erp_code, quantity::float8 AS qty, quoted_rate::float8 AS rate, al_qty_per_unit::float8 AS al, markup_factor::float8 AS f, party_email AS mail, account_email AS holder, validity_date::text AS till FROM price_quote ORDER BY id`)).toEqual([
    { docket_no: "E1", erp_code: "FA1", qty: 2, rate: 1000000, al: 1000, f: 1.25, mail: "buyer@alpha.com", holder: "puja.agarwal@laserpowerinfra.com", till: "2026-12-25" },
    { docket_no: "E1", erp_code: "FA2", qty: 5, rate: 600000, al: 500, f: 1.2, mail: "buyer@alpha.com", holder: "puja.agarwal@laserpowerinfra.com", till: "2026-12-25" },
    { docket_no: "E2", erp_code: "FA1", qty: 1, rate: 1000000, al: 1000, f: 1.2, mail: "", holder: "", till: "2026-12-05" }, // our own address is never the party's
  ]);
  expect((await docketMove(db, "E4", T, { price: 300, date: T })).skips).toEqual([{ item: "Item FA1", why: "MFG % is not given on the docket's item lines or in the costing sheet" }]);
  expect((await docketMove(db, "E1", T, { price: 300, date: T })).skips).toEqual([{ item: "Item FA3", why: "no aluminium in this item" }]);
});

it("a blank MFG % is taken from the costing team's sheet of the docket, read once", async () => {
  await pg.query("INSERT INTO sheet_snapshot (sheet_key, tab_name, row_no, data) VALUES ('COST_UPLOAD', 'Cost', 2, $1)", [JSON.stringify({ "ENQ Docket No": "E4", "Upload Costing Sheet": "L" })]);
  let reads = 0;
  const read = async () => { reads++; return [{ code: "FA1", al: 990, rms: 3, pct: { mfg: 0.1, prof: 0, extra: 0.01 } }]; };
  expect(await syncEnquiryQuotes(db, T, async () => { throw new Error("no access"); })).toMatchObject({ added: 0 });
  expect((await docketMove(db, "E4", T, { price: 300, date: T })).skips[0].why).toContain("costing sheet not read: no access");
  expect(await syncEnquiryQuotes(db, T, read)).toMatchObject({ added: 1 });
  expect(await syncEnquiryQuotes(db, T, read)).toMatchObject({ added: 0, updated: 4 });
  expect(reads).toBe(1);
  expect(await one(`SELECT al_qty_per_unit::float8 AS al, markup_factor::float8 AS f FROM price_quote WHERE docket_no = 'E4'`)).toEqual([{ al: 1000, f: 1.11 }]); // the price list's weight stays first
  await pg.exec("UPDATE price_quote SET closed_at = now(), closed_reason = 'test' WHERE docket_no = 'E4'");
});

it("a fall: one discount mail for the quotation, nothing sent until approved, then the next 2% counts from the new price", async () => {
  const sent: Mail[] = [], send = async (m: Mail) => { sent.push(m); return "id"; };
  const run = (price: number) => runPriceMove(db, T, { price, date: T }, send, { ...DEFAULT_RULES, cc: "entry@x.com" });
  expect(await run(290)).toMatchObject({ checked: 2, drafts: 1, falls: 0, errors: [] }); // E2 is past its validity
  expect(await run(280)).toMatchObject({ checked: 0, drafts: 0 }); // waits for the approval
  const before = await docketMove(db, "E1", T, { price: 290, date: T }), [draft] = before.quotations[0].drafts;
  // Rs 10 x 1000 kg x 1.25 = 12,500 per km: 20% = 2,500 offered
  expect(draft.mails).toHaveLength(1);
  expect(draft.mails[0].body).toContain("1. Item FA1, 2 km\n   Quoted rate: Rs 10,00,000.00 per km; total discount: Rs 2,500.00; net rate: Rs 9,97,500.00 per km\n2. Item FA2, 5 km");
  expect(draft.mails[0].body).not.toContain("12,500");
  expect(sent).toHaveLength(0);
  expect(await setValidity(db, "E1", "LQ1", "2026-12-30", "p@x.com")).toMatch(/waits for approval/);

  expect(await approveDraft(db, draft.id, "puja", T, send)).toBeNull();
  expect(sent).toMatchObject([{ to: "buyer@alpha.com", cc: "puja.agarwal@laserpowerinfra.com, entry@x.com" }]);
  const after = (await docketMove(db, "E1", T, { price: 290, date: T })).quotations[0];
  expect(after.items.map((i) => [i.baseAl, i.discount, i.left, i.net])).toEqual([[290, 2500, 10000, 997500], [290, 1200, 4800, 598800]]);
  expect(after.log).toHaveLength(1);
  await syncEnquiryQuotes(db, T); // the enquiry run does not undo it
  expect(await run(289)).toMatchObject({ drafts: 0 });

  // a rise from the new base: withdrawal and new quotation, from the net rate; rejected = nothing changes
  expect(await run(296)).toMatchObject({ drafts: 1 });
  const rise = (await docketMove(db, "E1", T, { price: 296, date: T })).quotations[0].drafts[0];
  expect(rise.mails.map((m) => m.subject)).toEqual(["Withdrawal of our quotation no. LQ1", "Revised quotation against our quotation no. LQ1"]);
  expect(rise.mails[1].body).toContain("Rate: Rs 10,05,000.00 per km"); // 997,500 + 6 x 1,250
  await rejectDraft(db, rise.id, "puja");
  expect(await one(`SELECT DISTINCT status FROM price_quote_event WHERE kind = 'RISE'`)).toEqual([{ status: "REJECTED" }]);
  expect(await run(296)).toMatchObject({ drafts: 0 });
  expect(sent).toHaveLength(1);
});

it("a validity set by a person holds, a missing address stops the sending, an award closes the quotation", async () => {
  expect(await setValidity(db, "E2", "LQ2", "2026-12-20", "p@x.com")).toBeNull();
  await syncEnquiryQuotes(db, T);
  expect(await runPriceMove(db, T, { price: 280, date: T }, undefined, DEFAULT_RULES)).toMatchObject({ drafts: 2 });
  const [d] = (await docketMove(db, "E2", T, { price: 280, date: T })).quotations[0].drafts;
  expect(d.blocked).toBe("the party's email and the mail address of the account holder (SOMEONE NEW)");
  await expect(approveDraft(db, d.id, "puja", T, async () => "id")).rejects.toThrow(/party's email/);
  await pg.exec(`UPDATE "SmartsheetTender" SET "contractNo" = 'C9' WHERE "docketNumber" = 'E2'`);
  expect(await syncEnquiryQuotes(db, T)).toMatchObject({ closed: 1 });
});

it("new days of the rate sheet are added to the copy; account holders are read one per line", async () => {
  const grid = [["DATE", "Alumimium", "Copper"], ["8-Dec-2026", "1", "1"], ["17-Dec-2026", "315", "900"], ["18-Dec-2026", "999", ""]];
  expect(await addNewRates(db, T, async () => grid)).toBe(2);
  expect(await one(`SELECT rate::float8 AS rate FROM rm_rate WHERE rm_name = 'Alumimium' ORDER BY rate_date DESC LIMIT 1`)).toEqual([{ rate: 315 }]);
  expect(readHolders("Puja  Agarwal = P@x.com\nnobody")).toEqual({ map: { "PUJA AGARWAL": "p@x.com" }, bad: ["nobody"] });
});
