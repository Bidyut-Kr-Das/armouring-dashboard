import { describe, expect, it } from "vitest";
import { clientColumns, TABLES, withColumns } from "../../lib/tables/defs.ts";
import { CLEAR_EDIT, keyOf, PM_FALL, PM_RISE, PM_WITHIN, TENDER_TABLES } from "../../lib/tables/defs-tender.ts";
import { TENDER_PAGES, TENDER_STAGES, tenderSide } from "../../lib/tender/pages.ts";
import { cleanSummary } from "../../lib/tender/page-summary.ts";
import { rolesWith } from "../../lib/access/roles.ts";
import { mayRead, sheetRows } from "../../lib/tables/handlers.ts";
import { isWebLink } from "../../lib/tables/shared.ts";
import { PGlite } from "@electric-sql/pglite";
import type { Prisma } from "../../lib/generated/prisma/client.ts";
import { defaultParams, parseTableParams } from "../../lib/tables/params.ts";
import { fetchFacet, fetchRows } from "../../lib/tables/query.ts";
import { ON_OFFICE_SERVER, shownAttachment } from "../../lib/tender/attachment.ts";
import { checkValue, EDIT_COLUMNS, readAssignedCounts, type EditField } from "../../lib/tender/enquiry-edit.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { schemaSql } from "../tender/_schema.ts";

const ASSET = [...new Set([...rolesWith("view.asset"), ...rolesWith("view.all")])];

describe("enquiry → quotation desk (laser-tender merge)", () => {
  it("turns a sheet header into a column key", () => {
    expect(keyOf("PROPOSE ERP ITEM NAME @ CODE")).toBe("proposeErpItemNameCode");
    expect(keyOf("Drum/km (Claude - input)")).toBe("drumKmClaudeInput");
    expect(keyOf("1st EXW/km (Claude)")).toBe("1stExwKmClaude");
  });

  it("has a registered table for every page, and a page for every table", () => {
    for (const p of TENDER_PAGES) expect(TABLES).toHaveProperty(p.table);
    // tq-price-move lives in defs-price-move.ts (its own page, app/quotation/price-move); tq-enquiries-new in defs-enquiry-write.ts (app/enquiry/new)
    // tq-log-auction lives in defs-freight.ts (app/logistics/_auction.tsx).
    // tq-schedule-lines opens from the item-schedule tiles (app/enquiry/schedules/lines), not from a desk page.
    // tq-contract-gtp-changes opens from a Contract GTP row (app/contract/gtp-changes).
    expect(new Set(TENDER_PAGES.map((p) => p.table))).toEqual(new Set([...Object.keys(TENDER_TABLES), "tq-price-move", "tq-enquiries-new", "tq-log-auction", "standard-csd", "type-test-reports"].filter((t) => t !== "tq-page-status" && t !== "tq-status-history" && t !== "tq-costing-diff" && t !== "tq-schedule-lines" && t !== "tq-contract-gtp-changes")));
  });

  it("keeps every table to signed-in readers (Asset: fewer), with its column keys unique", () => {
    for (const d of Object.values(TENDER_TABLES)) {
      expect(d.name.startsWith("tq-car") ? ASSET : d.name === "tq-page-status" ? rolesWith("edit.users") : []).toEqual(d.roles);
      expect(new Set(d.columns.map((c) => c.key)).size).toBe(d.columns.length);
    }
  });

  it("lists each stage's pages in its sidebar, other groups nested", () => {
    const side = tenderSide("quotation");
    const all = side.flatMap((s) => (s.children ? s.children : [s])).map((s) => s.path);
    expect(all).toEqual(TENDER_PAGES.filter((p) => p.stage === "quotation").map((p) => `/quotation/${p.slug}`));
    // The Quotation desk keeps only follow-up and price triggers; the rest is on the Masters desk, master data first (user, 15-Dec-26).
    expect(all).toEqual(["/quotation/history", "/quotation/pv-realisation", "/quotation/price-move"]);
    const masters = tenderSide("masters");
    expect(masters.slice(0, 6).map((s) => s.path)).toEqual(["rates", "bom-master", "dd-master", "drums-per-truck", "item-master", "spec-master"].map((x) => `/masters/${x}`));
    expect(masters.slice(6).map((s) => s.label)).toEqual(["Quotation tools", "Attachments and Approvals", "Supply and Performance"]);
  });
});

describe("contract, logistics and asset desks (laser-tender merge, part 2)", () => {
  it("has one page per stage and slug, and every stage has a first page", () => {
    expect(new Set(TENDER_PAGES.map((p) => `${p.stage}/${p.slug}`)).size).toBe(TENDER_PAGES.length);
    for (const st of TENDER_STAGES) expect(TENDER_PAGES.some((p) => p.stage === st)).toBe(true);
  });
  it("keeps the Asset pages to the roles that may view everything, on the page and in /api/tables", () => {
    for (const p of TENDER_PAGES.filter((x) => x.stage === "asset")) {
      expect(p.roles).toEqual(ASSET);
      expect((TABLES[p.table as keyof typeof TABLES] as { roles?: readonly string[] }).roles).toEqual(ASSET);
    }
    expect(ASSET).toEqual(["admin", "developer", "asset", "director"]);
    expect(tenderSide("asset", "viewer")).toEqual([]);
    expect(tenderSide("asset", "admin").length).toBe(8);
    expect(tenderSide("asset", "asset").length).toBe(8);
  });

  it("keeps an asset user to the Asset tables (laser-tender proxy.ts)", async () => {
    const asset = async () => "asset";
    expect(await mayRead(TENDER_TABLES["tq-cars"], asset)).toBe(true);
    expect(await mayRead(TENDER_TABLES["tq-car-vendor"], asset)).toBe(true);
    expect(await mayRead(TENDER_TABLES["tq-enquiries"], asset)).toBe(false);
    expect(await mayRead(TENDER_TABLES["tq-enquiries"], async () => "viewer")).toBe(true);
  });

  it("sales contract: dates as days, basic value in crore, the short-close rule and the stats tiles", () => {
    const d = TENDER_TABLES["tq-sales-contract"];
    const kind = (k: string) => d.columns.find((c) => c.key === k)?.kind;
    expect(["contractDate", "partyOrderDate", "deliveryDate"].map(kind)).toEqual(["day", "day", "day"]);
    expect(kind("basicValue")).toBe("number");
    const sql = d.source({ machine: "FLOW", since: new Date() }).sql;
    expect(sql).toContain("'TO BE SHORT CLOSED'");
    expect(sql).toContain("< 0.02 *");
    expect(d.stats?.map((s) => s.label)).toEqual(["Contract booking pending", "Contract lines", "MC to issue", "To offer for inspection", "Inspection pending", "DI to issue", "To dispatch", "Completed"]);
  });

  it("exports the shown columns with their labels; numbers stay numbers, yes/no in the column's words", () => {
    const cols = [
      { key: "id", label: "id", kind: "text" as const, hidden: true },
      { key: "name", label: "Name", kind: "text" as const },
      { key: "qty", label: "Qty", kind: "number" as const },
      { key: "ok", label: "OK", kind: "bool" as const, words: ["Done", "Open"] as const },
    ];
    expect(sheetRows(cols, [{ id: "1", name: "=A1", qty: 2.5, ok: false }, { id: "2", name: null, qty: null, ok: true }])).toEqual([
      ["Name", "Qty", "OK"],
      ["=A1", 2.5, "Open"],
      ["", "", "Done"],
    ]);
  });

  it("web links: only a whole http(s) address is a link; the link columns are marked and reach the browser; the export keeps the address", () => {
    for (const v of ["https://drive.google.com/file/d/abc/view", "http://example.com/a?b=1", "  HTTPS://EXAMPLE.COM/x "]) expect(isWebLink(v)).toBe(true);
    for (const v of ["javascript:alert(1)", "ftp://example.com/a", "ENC1.aa.bb.cc", "see https://example.com", "https://example.com and more", "https://", "Z:\\COSTING\\a.xlsx", "", null, 5])
      expect(isWebLink(v)).toBe(false);
    const links = (name: keyof typeof TENDER_TABLES) => clientColumns(TENDER_TABLES[name]).filter((c) => c.link).map((c) => c.label);
    expect(links("tq-approved-gtp")).toEqual(["GTP ATTACHMENT"]);
    expect(links("tq-mail-documents")).toEqual(["Drive link", "Mail link"]);
    expect(links("tq-costing-sheets")).toEqual(["Claude costing sheet", "Touhid costing sheet"]);
    expect(links("tq-performance")).toEqual(["Certificate file"]);
    // the Min / Max boxes in a column's filter are for number columns of the same table (user, 16-Dec-26)
    const enq = TENDER_TABLES["tq-enquiries"].columns;
    expect(enq.flatMap((c) => c.ranges ?? []).map((r) => enq.find((c) => c.key === r.key)?.kind)).toEqual(["number", "number"]);
    expect(links("tq-enquiries")).toEqual(["Auto costing", "Real costing"]); // attachment nested under each docket; costing sheets compared (user, 15-Dec-26)
    expect(sheetRows([{ key: "u", label: "Drive link", kind: "text", link: true }], [{ u: "https://example.com/a" }])[1]).toEqual(["https://example.com/a"]);
  });

  it("adds the columns a definition finds when served (car tabs: headers the sheet added later)", async () => {
    const base = TENDER_TABLES["tq-car-allotment"];
    const def = { ...base, columnsFor: async () => [...base.columns, { key: "newCol", label: "NEW COL", kind: "text" as const }] };
    expect((await withColumns(def)).columns.map((c) => c.key)).toEqual([...base.columns.map((c) => c.key), "newCol"]);
    expect(await withColumns(TENDER_TABLES["tq-enquiries"])).toBe(TENDER_TABLES["tq-enquiries"]);
    expect(typeof base.columnsFor).toBe("function");
  });
});

describe("enquiry list against the database (PGlite)", () => {
  it("Real GTP: a docket with no file of its own counts its items' pre-approved GTPs, as its item lines show them", { timeout: 60_000 }, async () => {
    const pg = new PGlite();
    await pg.exec(schemaSql());
    await pg.exec(`
      INSERT INTO enquiry (docket_no, utility, gtp_requirement) VALUES ('ENQ-1', 'Power Utility Ltd. (PUL)', 'Yes'), ('ENQ-2', 'Other Utility', 'Yes'), ('ENQ-3', 'Power Utility Limited', 'Yes');
      INSERT INTO enquiry_item (id, docket_no, propose_erp_item, gtp_required) VALUES (1, 'ENQ-1', 'Cable A@FA1', NULL), (2, 'ENQ-1', 'Cable B@FA2', NULL), (3, 'ENQ-1', 'Cable A@FA1', 'No'), (4, 'ENQ-2', 'Cable A@FA1', NULL), (5, 'ENQ-3', 'cable a@FA9', NULL);
      INSERT INTO item_document (item_id, docket_no, kind, status) VALUES (1, 'ENQ-1', 'GTP', 'GENERATED');
      INSERT INTO gtp_smartsheet_file ("id", "docketNumber", "name") VALUES ('F', 'ENQ-3', 'own.docx');`);
    await pg.query(`INSERT INTO sheet_snapshot (sheet_key, tab_name, row_no, data) VALUES ('PRE_APPROVED_GTP', 'Pree approved GTP', 2, $1)`,
      [JSON.stringify({ "ITEM CODE": "FA1", "Item Name": "Cable A", Utility: "Power Utility Limited", "GTP ATTACHMENT": "https://drive.example/g", "APPROVAL STATUS": "Approved" })]);
    // an Un Approved row is never matched by its item (user, 17-Dec-26)
    await pg.query(`INSERT INTO sheet_snapshot (sheet_key, tab_name, row_no, data) VALUES ('PRE_APPROVED_GTP', 'Pree approved GTP', 3, $1)`,
      [JSON.stringify({ "ITEM CODE": "FA1", "Item Name": "Cable A", Utility: "Power Utility Limited", "GTP ATTACHMENT": "https://drive.example/unapproved", "APPROVAL STATUS": "Un Approved" })]);
    const env = { client: { $queryRaw: async <T,>(q: Prisma.Sql) => (await pg.query(q.text, q.values)).rows as T }, since: new Date() };
    const read = async (t: "tq-enquiries" | "tq-item-docs") => (await fetchRows(TENDER_TABLES[t], defaultParams(TENDER_TABLES[t], "FLOW"), env)).rows;
    const dockets = Object.fromEntries((await read("tq-enquiries")).map((r) => [r.docketNumber, [r.realGtp, r.gtpItems, r.gtpItemsPre, r.gtpItemsReady, r.realGtpFiles ? "own file" : null, r.preGtpFiles && JSON.parse(String(r.preGtpFiles)).map((f: { href: string }) => f.href)]]));
    expect(dockets).toEqual({
      "ENQ-1": ["Pre-approved on items", 3, 2, 1, null, ["https://drive.example/g"]], // a line that needs no GTP counts too; one file is one link (user, 17-Dec-26)
      "ENQ-2": ["Not available", null, null, null, null, null],
      "ENQ-3": ["Available", 1, 1, 0, "own file", ["https://drive.example/g"]], // both: its own and the pre-approved one
    });
    const lines = (await read("tq-item-docs")).filter((r) => r.gtpRequired === "Required" && r.preGtp).map((r) => r.docket).sort();
    expect(lines).toEqual(["ENQ-1", "ENQ-3"]);
  });

  it("aluminium since the quotation: 2% or more either way, for a quoted docket of the last month that is not variable, awarded or lost; the tile counts them", { timeout: 60_000 }, async () => {
    const pg = new PGlite();
    await pg.exec(schemaSql());
    const day = (n: number) => `(now() AT TIME ZONE 'Asia/Kolkata')::date - ${n}`;
    await pg.exec(`
      INSERT INTO rm_rate (rate_date, rm_name, rate, source_tab) VALUES (${day(10)}, 'Alumimium', 100, 'DAILY RM RATES'), (${day(6)}, 'Alumimium', 110, 'DAILY RM RATES'),
        (${day(3)}, 'Alumimium', 101, 'DAILY RM RATES'), (${day(0)}, 'Alumimium', 102, 'DAILY RM RATES'), (${day(0)}, 'Copper', 900, 'DAILY RM RATES');
      INSERT INTO enquiry (docket_no, quotation_no, quotation_date) VALUES ('RISE', 'Q1', ${day(10)}), ('FALL', 'Q2', ${day(5)}), ('WITHIN', 'Q3', ${day(3)}),
        ('AWARDED', 'Q4', ${day(5)}), ('LOST', 'Q5', ${day(5)}), ('VARIABLE', 'Q6', ${day(5)}), ('OLD', 'Q7', ${day(60)}), ('UNQUOTED', NULL, NULL), ('COPPER', 'Q8', ${day(5)}), ('NORM', 'Q9', ${day(5)});
      -- only a docket whose Raw materials column names Al or Al Alloy (COPPER names Cu, NORM has no row)
      INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "contractNo", "LostStillScope", "aluminiumPrice", "aluminiumAlloyPrice", "copperTapePrice") VALUES
        ('1', now(), 'AWARDED', 'C1', NULL, 100, NULL, NULL), ('2', now(), 'LOST', NULL, 'Lost', 100, NULL, NULL), ('3', now(), 'RISE', NULL, NULL, 100, NULL, 900), ('4', now(), 'FALL', NULL, 'Still Scope', NULL, 300, NULL),
        ('5', now(), 'WITHIN', NULL, NULL, 100, 300, NULL), ('6', now(), 'VARIABLE', NULL, NULL, 100, NULL, NULL), ('7', now(), 'OLD', NULL, NULL, 100, NULL, NULL), ('8', now(), 'COPPER', NULL, NULL, NULL, NULL, 900);
      INSERT INTO enquiry_item (id, docket_no, offer_basis) VALUES (1, 'VARIABLE', 'VARIABLE'), (2, 'FALL', 'FIRM');`);
    const env = { client: { $queryRaw: async <T,>(q: Prisma.Sql) => (await pg.query(q.text, q.values)).rows as T }, since: new Date() };
    const def = TENDER_TABLES["tq-enquiries"];
    const page = await fetchRows(def, defaultParams(def, "FLOW"), env);
    // exactly 2% counts; the rate of a day without one is the last before it (day 5 reads day 6)
    expect(Object.fromEntries(page.rows.filter((r) => r.priceMove).map((r) => [r.docketNumber, [r.priceMove, r.priceMoveNote]]))).toEqual({
      RISE: [PM_RISE, "Rs 100 to Rs 102 (+2.00%)"], FALL: [PM_FALL, "Rs 110 to Rs 102 (-7.27%)"], WITHIN: [PM_WITHIN, "Rs 101 to Rs 102 (+0.99%)"] });
    expect(page.stats?.at(-2)?.value).toBe(2);
    const tile = def.stats!.at(-2)!.filter!;
    expect((await fetchRows(def, { ...defaultParams(def, "FLOW"), filters: { [tile.key]: [...tile.values] } }, env)).rows.map((r) => r.docketNumber).sort()).toEqual(["FALL", "RISE"]);
  });

  it("attachment: a plain link stays, an encrypted office-server path is never sent (page, filter values and export read the same rows); the count tiles", { timeout: 60_000 }, async () => {
    expect([shownAttachment("ENC1.aXY=.dGFn.ZGF0YQ=="), shownAttachment(" https://drive.example/f "), shownAttachment("  "), shownAttachment(null)]).toEqual([ON_OFFICE_SERVER, "https://drive.example/f", null, null]);
    const pg = new PGlite();
    await pg.exec(schemaSql());
    await pg.exec(`
      INSERT INTO enquiry (docket_no, enquiry_date, enquiry_category, quotation_no) VALUES
        ('ENQ-1', '2026-12-01', 'Tender', 'Q-1'), ('ENQ-2', '2026-12-02', 'Laser Tender', NULL), ('ENQ-3', '2026-12-03', 'Purchase', ' '),
        ('ENQ-4', '2026-12-04', 'Budgetary', 'Q-4'), ('ENQ-5', '2026-12-05', NULL, NULL);
      INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "attachmentUrl") VALUES
        ('1', now(), 'ENQ-1', 'ENC1.aXY=.dGFn.ZGF0YQ=='), ('2', now(), 'ENQ-2', 'https://drive.example/f'), ('3', now(), 'ENQ-3', '');`);
    await pg.exec(`INSERT INTO gtp_smartsheet_file ("id", "docketNumber", "name") VALUES ('DRIVE-B', 'ENQ-1', 'b.docx'), ('DRIVE-A', 'ENQ-1', 'a "1".docx');
      INSERT INTO attachment (id, docket_no, filename, storage_path) VALUES (7, 'ENQ-2', 'CSD 3C.pdf', 'x'), (8, 'ENQ-2', 'Drum.pdf', 'x'), (9, 'ENQ-2', 'BOQ.pdf', 'x');`);
    const def = TENDER_TABLES["tq-enquiries"];
    const client = { $queryRaw: async <T,>(q: Prisma.Sql) => (await pg.query(q.text, q.values)).rows as T };
    const page = await fetchRows(def, { ...defaultParams(def, "FLOW"), sort: "docketNumber", dir: "asc" }, { client, since: new Date() });
    expect(page.rows.map((r) => r.attachment)).toEqual([ON_OFFICE_SERVER, "https://drive.example/f", null, null, null]);
    // the Real columns carry their files, so the docket row links them (Puja, 16-Dec-26)
    const files = (i: number, k: string) => JSON.parse(String(page.rows[i][k] ?? "null"));
    expect(files(0, "realGtpFiles")).toEqual([{ id: "DRIVE-A", name: 'a "1".docx' }, { id: "DRIVE-B", name: "b.docx" }]);
    expect([files(1, "realGtpFiles"), files(1, "realCsdFiles"), files(1, "realDdFiles")]).toEqual([null, [{ id: "7", name: "CSD 3C.pdf" }], [{ id: "8", name: "Drum.pdf" }]]);
    expect(page.rows.map((r) => r.realGtp)).toEqual(["Available", "Not available", "Not available", "Not available", "Not available"]);
    expect(JSON.stringify(page.rows)).not.toContain("ENC1.");
    expect(sheetRows(def.columns, page.rows).flat().join("|")).not.toContain("ENC1.");
    // laser-tender app/page.tsx:1073-1078: Tenders 2 (Tender, Laser Tender), Purchases 1, Unclassified 2 (Budgetary, blank), With Quotation 2 (" " is none)
    expect(page.stats).toEqual([
      { label: "Total Records", value: 5, filter: { key: "tenderPurchase", values: [] } },
      { label: "Tenders", value: 2, note: "incl. Laser Tender", filter: { key: "tenderPurchase", values: ["Laser Tender", "Tender"] } },
      { label: "Purchases", value: 1, filter: { key: "tenderPurchase", values: ["Purchase"] } },
      { label: "Unclassified", value: 2, note: "Budgetary or blank type", filter: { key: "tenderPurchase", values: ["Budgetary", "Bugetary", ""] } },
      { label: "With Quotation", value: 2, filter: { key: "stage", values: ["Quoted"] } },
      { label: "Aluminium moved 2% or more", value: 0, note: "Firm aluminium quotations of the last month", filter: { key: "priceMove", values: [PM_RISE, PM_FALL] } },
      { label: "Price-move mails to approve", value: 0, note: "Discount or withdrawal drafted", filter: { key: "priceMoveStep", values: ["Discount to approve", "Withdrawal to approve"] } },
    ]);
    const tenders = await fetchRows(def, { ...defaultParams(def, "FLOW"), filters: { tenderPurchase: ["Tender"] } }, { client, since: new Date() });
    expect(tenders.stats?.map((s) => s.value)).toEqual([1, 1, 0, 0, 1, 0, 0]);

    // laser-tender app/page.tsx:37,846-875: "A, B" counts for both people; no name (no row, NULL, blank) = unallocated; a deleted enquiry is not counted
    await pg.exec(`
      UPDATE "SmartsheetTender" SET "allocatedTo" = 'PRITIKANA' WHERE id = '1';
      UPDATE "SmartsheetTender" SET "allocatedTo" = ' TASHMITA ,PRITIKANA,' WHERE id = '2';
      UPDATE "SmartsheetTender" SET "allocatedTo" = ' ' WHERE id = '3';
      INSERT INTO enquiry (docket_no, deleted_at) VALUES ('ENQ-9', now());
      INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "allocatedTo") VALUES ('4', now(), 'ENQ-4', 'AKASH'), ('9', now(), 'ENQ-9', 'AKASH');`);
    expect(await readAssignedCounts(pg as unknown as Db)).toEqual({ unallocated: 2, people: [{ name: "PRITIKANA", count: 2 }, { name: "AKASH", count: 1 }, { name: "TASHMITA", count: 1 }] });
    // the list's own Allocated To filter offers and matches the same names, with the same counts
    const env = { client, since: new Date() };
    expect((await fetchFacet(def, "allocatedTo", defaultParams(def, "FLOW"), "", 0, env)).options).toEqual([
      { value: "", count: 2 }, { value: "PRITIKANA", count: 2 }, { value: "AKASH", count: 1 }, { value: "TASHMITA", count: 1 },
    ]);
    const dockets = async (who: string) => (await fetchRows(def, { ...defaultParams(def, "FLOW"), filters: { allocatedTo: [who] } }, env)).rows.map((r) => r.docketNumber).sort();
    expect(await dockets("PRITIKANA")).toEqual(["ENQ-1", "ENQ-2"]);
    expect(await dockets("TASHMITA")).toEqual(["ENQ-2"]);
    expect(await dockets("")).toEqual(["ENQ-3", "ENQ-5"]);
    // the page's "Unallocated" link (?allocatedTo= with nothing after it) reaches the table as the blank choice
    expect(parseTableParams(def, new URLSearchParams("machine=FLOW&f.allocatedTo=")).filters).toEqual({ allocatedTo: [""] });
    // Real costing = the docket's newest upload with a link; draft price = each live line's newest revision, "-" when it has none
    await pg.exec(`INSERT INTO sheet_snapshot (sheet_key, tab_name, row_no, data) VALUES
        ('COST_UPLOAD', 'Cost', 1, '{"ENQ Docket No":"ENQ-1","Upload Costing Sheet":"old","Timestamp":"t1"}'), ('COST_UPLOAD', 'Cost', 2, '{"ENQ Docket No":" enq-1 ","Upload Costing Sheet":" new ","Timestamp":"t2"}'),
        ('COST_UPLOAD', 'Cost', 3, '{"ENQ Docket No":"ENQ-1","Upload Costing Sheet":" "}');
      INSERT INTO enquiry_item (id, docket_no, deleted_at) VALUES (901, 'ENQ-1', NULL), (902, 'ENQ-1', NULL), (903, 'ENQ-1', now());
      INSERT INTO costing_run (id, docket_no, revision) VALUES (901, 'ENQ-1', 2), (902, 'ENQ-1', 1);
      INSERT INTO item_costing (run_id, item_id, price_ex_gst) VALUES (901, 901, 20), (902, 901, 10), (901, 903, 99);`);
    const costed = (await fetchRows(def, { ...defaultParams(def, "FLOW"), sort: "docketNumber", dir: "asc" }, env)).rows;
    expect(costed.slice(0, 2).map((r) => [r.teamCosting, r.teamCostingNote, r.linePrice])).toEqual([["new", "t2", "20.00; -"], [null, null, null]]);
    expect((await fetchFacet(def, "teamCosting", defaultParams(def, "FLOW"), "", 0, env)).options).toEqual([{ value: "", count: 4 }, { value: "new", count: 1 }]);
    // "Draft costing" sits on the rows of those who may edit (app/enquiry/_desk.tsx): whoever may run a costing may edit enquiries too
    for (const role of rolesWith("edit.settings")) expect(rolesWith("edit.enquiry").includes(role) || rolesWith("edit.tender").includes(role)).toBe(true);
    await pg.close();
  });
});

describe("page summaries (laser-tender lib/pageSummary.ts)", () => {
  it("collapses whitespace, refuses an empty text, more than 40 words or an unknown page", () => {
    expect(cleanSummary("/enquiry/items", "  Item  wise\n view ")).toBe("Item wise view");
    expect(() => cleanSummary("/enquiry/items", "  \n ")).toThrow("without a summary");
    expect(() => cleanSummary("/enquiry/items", Array(41).fill("w").join(" "))).toThrow("40 words or fewer (this one has 41)");
    expect(cleanSummary("/enquiry/items", Array(40).fill("w").join(" "))).toHaveLength(79);
    expect(() => cleanSummary("/reports", "x")).toThrow("Unknown page");
  });
  it("the enquiry list edits in its rows exactly the fields the save accepts, with choices the save allows", () => {
    const cols = clientColumns(TENDER_TABLES["tq-enquiries"]).filter((c) => c.edit || c.editText);
    // tenderPurchase (enquiry type dropdown, user 15-Dec-26) is saved on the docket by its own action (app/enquiry/docket/actions.ts editEnquiryType)
    expect(new Set(cols.map((c) => c.key))).toEqual(new Set([...Object.keys(EDIT_COLUMNS), "tenderPurchase"]));
    // every fixed choice but the clearing one is a value the server check takes as it is
    for (const c of cols.filter((c) => c.key !== "tenderPurchase")) for (const v of (c.edit ?? []).filter((v) => v !== CLEAR_EDIT)) expect(checkValue(c.key as EditField, v)).toEqual({ ok: true, value: v });
    expect(cols.filter((c) => c.editText).map((c) => c.key)).toEqual(["contactNo", "status", "emailId", "emailSubjectLine"]);
    expect(cols.filter((c) => c.editText === "multiline").map((c) => c.key)).toEqual(["status"]);
  });
});
