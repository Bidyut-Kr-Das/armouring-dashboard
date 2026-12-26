
import { describe, expect, it } from "vitest";
import { closedSets, COLUMN_SETS, hasColumns } from "../../lib/access/columns.ts";
import { ownPages } from "../../lib/access/own-dockets.ts";
import { firstPage, isPageKey, pageKeyOf, rolePages } from "../../lib/access/pages.ts";
import { ROLE_KEYS } from "../../lib/access/roles.ts";
import { TABLES, type SqlTableDef } from "../../lib/tables/defs.ts";
import { FLOW_TABLES } from "../../lib/tables/defs-flow.ts";
import { columnTable } from "../../lib/tables/own.ts";

// Column access (user, 18-Dec-26): costing, GTP, CSD and drum drawing columns, each given per person.
const set = (k: string) => COLUMN_SETS.filter((s) => s.key === k);
const NONE = { role: "user", pages: { "/enquiry": "write" } }, ALL = { role: "viewer", pages: Object.fromEntries(COLUMN_SETS.map((s) => [s.key, "read"])) }, DEV = { role: "developer", pages: {} };
const keysOf = (name: keyof typeof TABLES, closed = COLUMN_SETS) => (columnTable(TABLES[name], closed) as SqlTableDef).columns.map((c) => c.key);
const gone = (name: keyof typeof TABLES, k: string) => TABLES[name].columns.map((c) => c.key).filter((c) => !keysOf(name, set(k)).includes(c)).sort();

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
    expect(gone("tq-enquiries", "col:costing")).toEqual(["aiCosting", "aiCostingNote", "aluminiumRate", "attachment", "copperRate", "costingDiff", "costingGap", "cvaValue", "linePrice", "linePriceList", "notCostedWhy", "priceMove", "priceMoveNote", "priceMoveStep", "rawMaterials", "teamCosting", "teamCostingNote"]);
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
