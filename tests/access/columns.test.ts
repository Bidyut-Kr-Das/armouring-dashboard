import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { closedApi, closedSets, COLUMN_SETS, hasColumns, kindSet } from "../../lib/access/columns.ts";
import { ownPages } from "../../lib/access/own-dockets.ts";
import { firstPage, isPageKey, pageKeyOf, rolePages } from "../../lib/access/pages.ts";
import { ROLE_KEYS } from "../../lib/access/roles.ts";
import type { Prisma } from "../../lib/generated/prisma/client.ts";
import { TABLES, type SqlTableDef } from "../../lib/tables/defs.ts";
import { FLOW_TABLES } from "../../lib/tables/defs-flow.ts";
import { columnTable, tableFor } from "../../lib/tables/own.ts";
import { defaultParams } from "../../lib/tables/params.ts";
import { fetchRows } from "../../lib/tables/query.ts";
import { fileClosed } from "../../lib/tender/own.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { schemaSql } from "../tender/_schema.ts";

// Column access (user, 18-Dec-26): costing, GTP, CSD and drum drawing columns, each given per person.
const set = (k: string) => COLUMN_SETS.filter((s) => s.key === k);
const NONE = { role: "user", pages: { "/enquiry": "write" } }, ALL = { role: "viewer", pages: Object.fromEntries(COLUMN_SETS.map((s) => [s.key, "read"])) }, DEV = { role: "developer", pages: {} };
const keysOf = (name: keyof typeof TABLES, closed = COLUMN_SETS) => (columnTable(TABLES[name], closed) as SqlTableDef).columns.map((c) => c.key);
const gone = (name: keyof typeof TABLES, k: string) => TABLES[name].columns.map((c) => c.key).filter((c) => !keysOf(name, set(k)).includes(c)).sort();
let pg: PGlite, db: Db;
const env = () => ({ client: { $queryRaw: async (q: Prisma.Sql) => (await pg.query(q.text, q.values)).rows } }) as never;

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(schemaSql());
  db = { query: (t, p) => pg.query(t, p as unknown[]) } as Db;
  await pg.query(`INSERT INTO enquiry (docket_no, party_name, enquiry_date) VALUES ('ENQ-1', 'P', '2026-12-01')`);
  await pg.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "attachmentUrl") VALUES ('ENQ-1', now(), 'ENQ-1', 'https://drive.example/costing')`);
  await pg.query(`UPDATE "SmartsheetTender" SET "allocatedTo" = 'PRITIKANA', "cvaValue" = '77'`);
  for (const f of ["Spec.pdf", "Costing_1_P.xlsx", "GTP 33kV.pdf", "CSD 3C.pdf", "Drum drawing.pdf"])
    await pg.query(`INSERT INTO attachment (docket_no, filename, kind, source, storage_path) VALUES ('ENQ-1', $1, 'x', 'upload', 'a')`, [f]);
}, 120_000);

describe("column access", () => {
  it("is given like a page, to nobody by a role; the admin and a developer have all", () => {
    for (const s of COLUMN_SETS) {
      expect(isPageKey(s.key)).toBe(true);
      expect(pageKeyOf(`/${s.key}`)).toBeNull();
      for (const r of ROLE_KEYS) expect(rolePages(r), r).not.toHaveProperty(s.key);
    }
    expect(closedSets(NONE)).toHaveLength(4);
    expect(closedSets(ALL)).toHaveLength(0);
    expect(closedSets(DEV)).toHaveLength(0);
    expect(closedSets({ role: "admin", pages: {} })).toHaveLength(0); // the admin sees everything (user, 18-Dec-26)
    expect(closedSets(null)).toHaveLength(4);
    expect(hasColumns({ role: "user", pages: { "col:gtp": "read" } }, "col:gtp")).toBe(true);
    expect(firstPage({ role: "viewer", pages: { "col:gtp": "read" } })).toBeNull(); // not a page to land on
    // the people kept to their own dockets: their one page, the document sets given to them, never costing
    expect(ownPages({ "/quotation": "write", "col:gtp": "read", "col:costing": "read" })).toEqual({ "/enquiry": "write", "col:gtp": "read", "col:csd": "read", "col:dd": "read" });
    expect(closedSets({ role: "user", pages: ownPages({}) }).map((s) => s.key)).toEqual(["col:costing"]); // GTP, CSD, drum drawing always (Puja, 18-Dec-26)
  });

  it("takes exactly its own columns out of the enquiry list", () => {
    expect(gone("tq-enquiries", "col:costing")).toEqual(["aiCosting", "aiCostingNote", "aluminiumRate", "attachment", "copperRate", "costingDiff", "costingGap", "cvaValue", "linePrice", "notCostedWhy", "priceMove", "priceMoveNote", "priceMoveStep", "rawMaterials", "teamCosting", "teamCostingNote"]);
    // with the costing set go every costing figure of the list: CVA, rates, draft price, price move (user, 18-Dec-26)
    expect(keysOf("tq-enquiries", set("col:gtp"))).toContain("cvaValue");
    expect(gone("tq-enquiries", "col:gtp")).toEqual(["autoGtpMessage", "autoGtpRecord", "autoGtpStatus", "compareGtp", "gtpItems", "gtpItemsPre", "gtpItemsReady", "lineGtp", "preGtpFiles", "realGtp", "realGtpFiles"]);
    expect(gone("tq-enquiries", "col:csd")).toEqual(["compareCsd", "csdDims", "csdPlain", "lineCsd", "realCsd", "realCsdFiles", "stdCsdItems"]);
    expect(gone("tq-enquiries", "col:dd")).toEqual(["compareDd", "lineDd", "realDd", "realDdFiles"]);
    // every column of a document group is in a set: none is left when all four are closed
    expect((columnTable(TABLES["tq-enquiries"], COLUMN_SETS) as SqlTableDef).columns.filter((c) => c.group)).toEqual([]);
    expect(keysOf("tq-item-docs").filter((k) => /gtp|csd|dd|sunil/i.test(k))).toEqual([]);
    expect(columnTable(TABLES["tq-enquiries"], [])).toBe(TABLES["tq-enquiries"]);
    expect(columnTable(TABLES["tq-quotations"], COLUMN_SETS)).toBe(TABLES["tq-quotations"]); // other tables as they are
  });

  it("closes the tables only those columns open, and the stored costing sheet of Business Flow", async () => {
    expect(columnTable(TABLES["tq-costing-diff"], set("col:costing"))).toBeNull();
    expect(columnTable(TABLES["tq-costing-sheets"], set("col:costing"))).toBeNull();
    expect(columnTable(TABLES["tq-costing-sheets"], set("col:gtp"))).toBe(TABLES["tq-costing-sheets"]);
    expect(columnTable(TABLES["gtp-compare-rows"], set("col:gtp"))).toBeNull();
    const flow = columnTable(FLOW_TABLES["flow-enquiries"], set("col:costing"))!;
    expect(flow.columns.map((c) => c.key)).not.toContain("attachment");
    expect(FLOW_TABLES["flow-enquiries"].columns.map((c) => c.key)).toContain("attachment");
  });

  it("reads the list and a docket's files without what is closed", async () => {
    const read = async (name: keyof typeof TABLES, user: unknown) => { const def = tableFor(TABLES[name], user as never)!; return (await fetchRows(def, defaultParams(def, "FLOW", ""), env())) as { rows: Record<string, unknown>[]; total: number }; };
    const all = (await read("tq-enquiries", ALL)).rows[0];
    expect(all.attachment).toBe("https://drive.example/costing");
    for (const f of ["Spec.pdf", "Costing_1_P.xlsx", "GTP 33kV.pdf", "CSD 3C.pdf", "Drum drawing.pdf"]) expect(String(all.attachmentFiles)).toContain(f);
    const none = (await read("tq-enquiries", NONE)).rows[0];
    expect(none).not.toHaveProperty("attachment");
    expect(none).not.toHaveProperty("aiCosting");
    expect(none).not.toHaveProperty("lineGtp");
    expect(JSON.parse(String(none.attachmentFiles)).map((f: { name: string }) => f.name)).toEqual(["Spec.pdf"]);
    const gtpOnly = (await read("tq-enquiries", { role: "user", pages: { "col:gtp": "read" } })).rows[0];
    expect(gtpOnly).toHaveProperty("lineGtp");
    expect(JSON.parse(String(gtpOnly.attachmentFiles)).map((f: { name: string }) => f.name).sort()).toEqual(["GTP 33kV.pdf", "Spec.pdf"]);
    expect((await read("tq-docket-attachments", ALL)).total).toBe(5);
    expect((await read("tq-docket-attachments", NONE)).total).toBe(1);
    expect((await read("tq-docket-attachments", DEV)).total).toBe(5);
    for (const name of ["tq-items", "tq-item-docs"] as const) await read(name, NONE); // the narrowed SQL runs
    // a person kept to his own dockets: both narrowings, one over the other
    const OWN = { role: "user", own: "PRITIKANA", pages: ownPages({ "col:gtp": "read", "col:costing": "read" }) };
    const mine = (await read("tq-enquiries", OWN)).rows[0];
    expect(mine).toHaveProperty("lineGtp");
    for (const k of ["lineCsd", "lineDd"]) expect(mine, k).toHaveProperty(k);
    for (const k of ["aiCosting", "attachment", "cvaValue"]) expect(mine, k).not.toHaveProperty(k);
    expect(JSON.parse(String(mine.attachmentFiles)).map((f: { name: string }) => f.name).sort()).toEqual(["CSD 3C.pdf", "Drum drawing.pdf", "GTP 33kV.pdf", "Spec.pdf"]);
    expect((await read("tq-docket-attachments", OWN)).total).toBe(4);
    expect((await read("tq-enquiries", { ...OWN, own: "TASHMITA" })).total).toBe(0);
  }, 60_000);

  it("refuses a closed file, a closed API and a closed document kind", async () => {
    const ids = (await pg.query<{ id: string; filename: string }>(`SELECT id::text, filename FROM attachment`)).rows;
    for (const f of ids) {
      expect(await fileClosed(db, NONE, f.id), f.filename).toBe(f.filename !== "Spec.pdf");
      expect(await fileClosed(db, ALL, f.id)).toBe(false);
      expect(await fileClosed(db, { role: "user", pages: { "col:csd": "read" } }, f.id), f.filename).toBe(!["Spec.pdf", "CSD 3C.pdf"].includes(f.filename));
    }
    expect(closedApi(NONE, "/api/gtp/compare")).toBe(true);
    expect(closedApi(NONE, "/api/enquiry/csd")).toBe(false); // by the drawing's kind, in the route
    expect(closedApi(NONE, "/api/enquiry/cost-run")).toBe(true);
    expect(closedApi(NONE, "/api/enquiry/attachment")).toBe(false); // checked by the file's name
    expect(closedApi(ALL, "/api/gtp/compare")).toBe(false);
    expect([kindSet("GTP"), kindSet("CSD"), kindSet("DD"), kindSet("x")]).toEqual(["col:gtp", "col:csd", "col:dd", null]);
  });
});

it("a docket's parts are given per person: one, both or neither; the admin and a developer have both; the access screen lists them", async () => {
  const { partsOf } = await import("../../lib/access/columns.ts");
  const { isPageKey } = await import("../../lib/access/pages.ts");
  const { ownPages } = await import("../../lib/access/own-dockets.ts");
  expect(partsOf({ role: "user", pages: {} })).toEqual([]);
  expect(partsOf({ role: "user", pages: { "part:C": "read" } })).toEqual(["C"]);
  expect(partsOf({ role: "user", pages: { "part:CO": "read" } })).toEqual(["CO"]);
  expect(partsOf({ role: "user", pages: { "part:C": "read", "part:CO": "write" } })).toEqual(["C", "CO"]);
  expect(partsOf({ role: "developer", pages: {} })).toEqual(["C", "CO"]);
  expect(partsOf(null)).toEqual([]);
  expect(isPageKey("part:C") && isPageKey("part:CO")).toBe(true);
  // a person kept to his own dockets keeps the part he was given
  expect(ownPages({ "part:CO": "read" })["part:CO"]).toBe("read");
});

it("a person given one part only does not see the other part's dockets and lines; a docket of both kinds, or with no lines, stays", async () => {
  const { mayOpenDocket } = await import("../../lib/tender/own.ts");
  await pg.query(`INSERT INTO enquiry (docket_no, party_name, enquiry_date) VALUES ('P-CABLE', 'P', '2026-12-02'), ('P-COND', 'P', '2026-12-02'), ('P-BOTH', 'P', '2026-12-02'), ('P-NONE', 'P', '2026-12-02')`);
  await pg.query(`INSERT INTO enquiry_item (docket_no, party_item_name, part) VALUES ('P-CABLE', 'a', 'C'), ('P-COND', 'b', 'CO'), ('P-BOTH', 'c', 'C'), ('P-BOTH', 'd', 'CO'), ('P-BOTH', 'e', NULL)`);
  const CO = { role: "user", pages: { "/enquiry": "write", "part:CO": "read" } }, C = { role: "user", pages: { "/enquiry": "write", "part:C": "read" } };
  const BOTH = { role: "user", pages: { "/enquiry": "write", "part:C": "read", "part:CO": "read" } };
  const read = async (name: keyof typeof TABLES, user: unknown) => { const def = tableFor(TABLES[name], user as never)!; return ((await fetchRows(def, defaultParams(def, "FLOW", ""), env())) as { rows: Record<string, unknown>[] }).rows; };
  const dockets = async (user: object) => (await read("tq-enquiries", user)).map((r) => String(r.docketNumber)).filter((d) => d.startsWith("P-")).sort();
  expect(await dockets(CO)).toEqual(["P-BOTH", "P-COND", "P-NONE"]);
  expect(await dockets(C)).toEqual(["P-BOTH", "P-CABLE", "P-NONE"]);
  for (const u of [BOTH, NONE, DEV]) expect(await dockets(u)).toEqual(["P-BOTH", "P-CABLE", "P-COND", "P-NONE"]);
  // the row of a docket of both kinds: his part's lines only (the undecided line stays), and no count of the other part
  const both = async (user: object) => { const r = (await read("tq-enquiries", user)).find((x) => x.docketNumber === "P-BOTH")!; return [r.itemName, r.linePartyItem, r.lineCount, r.cableLines, r.conductorLines]; };
  expect(await both(CO)).toEqual(["d; e", "d; e", 2, 0, 1]);
  expect(await both(C)).toEqual(["c; e", "c; e", 2, 1, 0]);
  expect(await both(BOTH)).toEqual(["c; d; e", "c; d; e", 3, 1, 1]);
  const lines = async (user: object) => (await read("tq-item-compare", user)).map((r) => String(r.partyItemName)).sort();
  expect(await lines(CO)).toEqual(["b", "d", "e"]);
  expect(await lines(C)).toEqual(["a", "c", "e"]);
  expect(await Promise.all(["P-CABLE", "P-COND", "P-BOTH", "P-NONE"].map((d) => mayOpenDocket(db, CO, d)))).toEqual([false, true, true, true]);
  expect(await Promise.all(["P-CABLE", "P-COND", "P-BOTH", "P-NONE"].map((d) => mayOpenDocket(db, C, d)))).toEqual([true, false, true, true]);
  expect(await mayOpenDocket(db, NONE, "P-CABLE")).toBe(true);
});
