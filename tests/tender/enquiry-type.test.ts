// Blank enquiry types filled by the app (Puja, 16-Dec-26).
import { expect, test, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import type { Db } from "../../lib/tender/sql.ts";
import type { MessagesClient } from "../../lib/tender/mail-extract.ts";
import { schemaSql } from "./_schema.ts";
import { fillEnquiryTypes, isTenderParty, typeFromWords } from "../../lib/tender/enquiry-type.ts";
import { upsertEnquiry } from "../../lib/tender/sync/smartsheet.ts";
import { loadColumns } from "../../lib/tender/sql.ts";
vi.setConfig({ testTimeout: 60_000 });

const type = (s: string, h = {}, p = "") => typeFromWords(s, h, p)?.type ?? null;

test("the subject's own words settle the type; an RFQ alone does not", () => {
  for (const s of ["Create the docket |2026_UPCLC_102365_1 | SE-UPCL Corporate", "GEM/2026/B/8169421", "2026_REFHQ_192398_1", "Tender Enquiry No.: CC27FK005"]) expect(type(s)).toBe("Laser Tender");
  for (const s of ["Purchase Enquiry of LT AB Cable for LT Extension Work-Reg.", "PURCHASE REQUIREMENT FOR AB CABLE -UNDER RDSS PROJECT"]) expect(type(s)).toBe("Purchase");
  expect(type("Tender Enquiry of UG Cable for Development of External Electrification")).toBe("Tender");
  expect(type("Tender enquiry of Cable for CESC", {}, "LASER POWER & INFRA LTD.")).toBe("Laser Tender");
  expect(type("BUDGETORY QUOTE : HT XLPE POWER CABLE")).toBe("Budgetary");
  expect(type("TENDER ENQUIRY- FOR PURCHASE CABLES RAJASTHAN DISCOM")).toBe("Tender");
  for (const s of ["RFQ - Conductor for TPSODL", "Requesting Quotation For Cables", "", "Enquiry Test Mail"]) expect(type(s)).toBeNull();
});

test("a utility's record settles a bare tender number; an EPC's record, or a short one, does not", () => {
  expect(type("208/PR/JBVNL/2026-27", { "Laser Tender": 9, Tender: 1 })).toBe("Laser Tender");
  expect(type("RFQ for cables", { Purchase: 20 })).toBeNull();
  expect(isTenderParty({ "Laser Tender": 2 })).toBe(false);
  expect(isTenderParty({ "Laser Tender": 3, Tender: 1 })).toBe(false);
});

async function setup() {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  return pg as unknown as Db;
}
const reply = (a: object) => vi.fn<(req: { messages: { content: string }[] }) => Promise<object>>(async () => ({ stop_reason: "end_turn", parsed_output: a }));
const ai = (parse: unknown) => ({ messages: { parse } }) as unknown as MessagesClient;
const row = async (db: Db, d: string) => (await db.query(`SELECT enquiry_category AS type, field_source->'enquiry_category' AS src FROM enquiry WHERE docket_no = $1`, [d])).rows[0];

test("blank types are filled, pending dockets first; typed and deleted dockets are left alone; every fill is in the audit log", async () => {
  const db = await setup();
  await db.query(`INSERT INTO enquiry (docket_no, party_name, email_subject, enquiry_category, quotation_no, enquiry_date, deleted_at) VALUES
    ('ENQ-1', 'A', 'Purchase Enquiry of cable', NULL, NULL, '2026-12-10', NULL), ('ENQ-2', 'A', 'Purchase Enquiry of cable', 'Tender', NULL, '2026-12-10', NULL),
    ('ENQ-3', 'A', 'Purchase Enquiry of cable', ' ', 'LQ-1', '2026-12-12', NULL), ('ENQ-4', 'A', 'Purchase Enquiry of cable', NULL, NULL, '2026-12-10', now()),
    ('ENQ-5', 'Western Railway', '10265055', NULL, NULL, '2026-12-10', NULL), ('ENQ-6', 'WESTERN RAILWAY ', 'x', 'Laser Tender', 'Q', '2026-12-01', NULL),
    ('ENQ-7', 'Western Railway', 'x', 'Laser Tender', 'Q', '2026-12-01', NULL), ('ENQ-8', 'Western Railway', 'x', 'Laser Tender', 'Q', '2026-12-01', NULL)`);
  expect(await fillEnquiryTypes(db)).toEqual({ blank: 3, filled: 3, unsure: 0, waiting: 0 });
  expect([(await row(db, "ENQ-1")).type, (await row(db, "ENQ-2")).type, (await row(db, "ENQ-3")).type, (await row(db, "ENQ-4")).type, (await row(db, "ENQ-5")).type]).toEqual(["Purchase", "Tender", "Purchase", null, "Laser Tender"]);
  expect((await row(db, "ENQ-1")).src).toMatchObject({ source: "auto", note: 'Auto: subject says "Purchase Enquiry"' });
  expect((await db.query(`SELECT pk FROM audit_log WHERE actor = 'auto-type' ORDER BY id`)).rows.map((r) => r.pk)).toEqual(["ENQ-5", "ENQ-1", "ENQ-3"]);
});

test("the AI: a sure, quoted answer is saved; an unproven or unsure one stays blank and is asked again only when the docket changes", async () => {
  const db = await setup();
  await db.query(`INSERT INTO enquiry (docket_no, party_name, email_subject) VALUES ('ENQ-1', 'EPC', 'Offer for participating tender in Rajasthan')`);
  const invented = reply({ type: "Purchase", confidence: "high", quote: "we have received the order" });
  expect(await fillEnquiryTypes(db, { client: ai(invented) })).toMatchObject({ filled: 0, unsure: 1 });
  expect(await row(db, "ENQ-1")).toMatchObject({ type: null, src: { note: "Not sure: maybe Purchase" } });
  await fillEnquiryTypes(db, { client: ai(invented) });
  expect(invented).toHaveBeenCalledTimes(1);
  await db.query(`INSERT INTO enquiry_item (docket_no, party_item_name) VALUES ('ENQ-1', '3C x 300')`);
  const sure = reply({ type: "Tender", confidence: "high", quote: "participating tender" });
  expect(await fillEnquiryTypes(db, { client: ai(sure) })).toMatchObject({ filled: 1 });
  expect(sure.mock.calls[0][0].messages[0].content).toContain("3C x 300");
  expect((await row(db, "ENQ-1")).type).toBe("Tender");
});

test("an AI failure leaves the docket waiting, not marked", async () => {
  const db = await setup();
  await db.query(`INSERT INTO enquiry (docket_no, email_subject) VALUES ('ENQ-1', 'RFQ cables'), ('ENQ-2', 'Purchase enquiry')`);
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await fillEnquiryTypes(db, { client: ai(async () => { throw new Error("overloaded"); }) })).toEqual({ blank: 2, filled: 1, unsure: 0, waiting: 1 });
  expect((await row(db, "ENQ-1")).src).toBeNull();
});

test("a person's choice stands, also a cleared one; Smartsheet's blank keeps the app's type and its own type replaces it", async () => {
  const db = await setup();
  await db.query(`INSERT INTO enquiry (docket_no, email_subject, field_source) VALUES ('ENQ-1', 'Purchase enquiry', '{"enquiry_category":{"source":"manual"}}'), ('ENQ-2', 'Purchase enquiry', '{}')`);
  await fillEnquiryTypes(db);
  expect((await row(db, "ENQ-1")).type).toBeNull();
  const base = Object.fromEntries(loadColumns().sales_enquiry.map((c) => [c.db_column, c.pg_type === "boolean" ? false : null]));
  const sync = (cat: string | null) => upsertEnquiry(db, "1", { record: { ...base, docket_no: "ENQ-2", enquiry_category: cat }, legacy: {}, unmappedTitles: [], smartsheetRowId: "5", modifiedAt: null });
  await sync(null);
  expect(await row(db, "ENQ-2")).toMatchObject({ type: "Purchase", src: { source: "auto" } });
  await sync("Tender");
  expect(await row(db, "ENQ-2")).toEqual({ type: "Tender", src: null });
});
