import { describe, expect, it, vi } from "vitest";
import { Prisma } from "../../lib/generated/prisma/client.ts";
import type { RowsTableDef, SqlTableDef } from "../../lib/tables/defs.ts";
import { formatFormula, parseFormula } from "../../lib/tables/formula.ts";
import { formulaFor, hasFormula, limitTable } from "../../lib/tables/limit.ts";
import { defaultParams } from "../../lib/tables/params.ts";
import { fetchFacet, fetchRows } from "../../lib/tables/query.ts";
import { keptToDockets, mayOpenAttachment, mayOpenDocket, ownRefusal } from "../../lib/tender/own.ts";
import type { Db } from "../../lib/tender/sql.ts";

const columns = [
  { key: "status", label: "Status", kind: "text" as const },
  { key: "due", label: "Due", kind: "day" as const },
  { key: "km", label: "km", kind: "number" as const },
  { key: "ok", label: "Approved", kind: "bool" as const },
];
const parse = (s: string) => parseFormula(s, columns, "2026-12-26");

describe("filter formula", () => {
  it("reads every condition and writes it back the same", () => {
    const text = '[Status] IN ("Open", "a \\"b\\"")\nAND [Status] CONTAINS "x"\nAND [Due] BETWEEN 2026-01-01 AND 2026-03-31\nAND [km] >= 1.5\nAND [Approved] = YES';
    const r = parse(text);
    expect(r.errors).toEqual([]);
    expect(r.view).toEqual({ filters: { status: ["Open", 'a "b"'], ok: ["true"] }, text: { status: "x" }, range: { due: { ge: "2026-01-01", le: "2026-03-31" }, km: { ge: "1.5" } } });
    expect(formatFormula(r.view, columns)).toBe(text);
  });
  it("moves with the day", () => {
    expect(parse("[Due] = TODAY").view.range.due).toEqual({ ge: "2026-12-26", le: "2026-12-26" });
    expect(parse("[Due] BEFORE TODAY").view.range.due).toEqual({ le: "2026-12-25" });
    expect(parse("[Due] >= YESTERDAY AND [Due] <= TODAY").view.range.due).toEqual({ ge: "2026-12-25", le: "2026-12-26" });
  });
  it("refuses what it cannot apply whole", () => {
    for (const bad of ["", "[Nope] IN (\"a\")", '[Status] IN ("a") OR [Status] IN ("b")', '[Status] IN ("a") AND', '[Status] IN ("a") AND [Status] IN ("b")', "[Due] = 2026-02-31", "[km] >= abc", '[km] CONTAINS "1"', '[Status] = "Open"', '[Status] CONTAINS ""', '[Status IN ("a")', "[km] AFTER 2", "[km] >= 1 AND [km] >= 2"])
      expect(parse(bad).errors, bad).not.toEqual([]);
  });
});

describe("rows a person may see", () => {
  const LIMITED = { id: "u1", role: "viewer" }, FREE = { id: "u2", role: "viewer" }, DEV = { id: "u1", role: "developer" };
  const scope = { machine: "X", since: new Date(), key: "" };
  const env = { since: new Date(), client: { $queryRaw: async () => [] } } as never;
  const sql: SqlTableDef = { name: "t", title: "T", columns, defaultSort: null, defaultSize: 10, defaultOrder: Prisma.sql`"km"`, tiebreak: Prisma.sql`"km"`, source: () => Prisma.sql`(SELECT * FROM x) t` };
  const rows: RowsTableDef = { name: "r", title: "R", columns, defaultSort: null, defaultSize: 10, rows: async () => [{ status: "Open", due: "2026-01-01", km: 1, ok: true }, { status: "Closed", due: "2026-02-01", km: 2, ok: false }] };
  /** Answers the queries of lib/tender/own.ts: u1's formula lets only ENQ-1 through. */
  const asked: string[] = [];
  const db: Db = {
    async query(text, params = []) {
      asked.push(text);
      if (/FROM table_formula/.test(text)) return { rows: params[0] === "u1" && params[1] === "tq-enquiries" ? [{ formula: '[partyName] CONTAINS "Acme"' }] : [] };
      if (/^SELECT docket_no, filename FROM attachment/.test(text)) return { rows: [{ docket_no: params[0], filename: "Costing.xlsx" }] };
      return { rows: params.includes("%Acme%") && params.includes("ENQ-1") ? [{}] : [] };
    },
  };

  it("leaves the table alone without a formula, and for a developer", async () => {
    expect(await limitTable(sql, null)).toBe(sql);
    expect(await formulaFor(db, FREE, "tq-enquiries")).toBeNull();
    expect(await formulaFor(db, DEV, "tq-enquiries")).toBeNull();
  });
  it("knows who is limited anywhere, for the assistant and the AI connector", async () => {
    const has: Db = { query: async (_t, p) => ({ rows: p?.[0] === "u1" ? [{}] : [] }) };
    expect([await hasFormula(has, LIMITED), await hasFormula(has, FREE), await hasFormula(has, DEV)]).toEqual([true, false, false]);
  });
  it("limits nobody before the migration, and stops on any other failure", async () => {
    const failing = (message: string): Db => ({ query: async () => { throw new Error(message); } });
    expect(await formulaFor(failing('relation "table_formula" does not exist'), LIMITED, "t")).toBeNull();
    await expect(formulaFor(failing("connection lost"), LIMITED, "t")).rejects.toThrow("connection lost");
  });
  it("puts the condition inside a SQL table's own source, its values bound", async () => {
    const s = (await limitTable(sql, '[Status] IN ("Open")') as SqlTableDef).source(scope);
    expect(s.sql).toBe(`(SELECT * FROM (SELECT * FROM x) t WHERE coalesce(("status")::text, '') IN (?)) t`);
    expect(s.values).toEqual(["Open"]);
  });
  it("limits a computed table's rows and filter choices, and the reader's own filter cannot widen it", async () => {
    const d = await limitTable(rows, '[Status] IN ("Open")');
    expect((await fetchRows(d, defaultParams(d, "X"), env)).rows.map((r) => r.status)).toEqual(["Open"]);
    expect((await fetchRows(d, { ...defaultParams(d, "X"), filters: { status: ["Closed"] } }, env)).total).toBe(0);
    expect((await fetchFacet(d, "status", defaultParams(d, "X"), "", 0, env)).options.map((o) => o.value)).toEqual(["", "Open"]);
  });
  it("shows no rows when the formula no longer fits the table", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const f of ['[Gone] IN ("a")', ""]) {
      expect((await limitTable(sql, f) as SqlTableDef).source(scope).sql).toContain("WHERE FALSE");
      const d = await limitTable(rows, f);
      expect((await fetchRows(d, defaultParams(d, "X"), env)).total).toBe(0);
    }
    quiet.mockRestore();
  });
  it("closes the dockets and files the Enquiries formula hides", async () => {
    expect(await keptToDockets(db, LIMITED)).toBe(true);
    expect(await mayOpenDocket(db, LIMITED, "ENQ-1")).toBe(true);
    expect(await mayOpenDocket(db, LIMITED, "ENQ-2")).toBe(false);
    expect(asked.at(-1)).toContain("ILIKE");
    expect(await mayOpenDocket(db, FREE, "ENQ-2")).toBe(true);
    expect((await ownRefusal(db, LIMITED, { docket: "ENQ-2" }))?.status).toBe(403);
    expect(await ownRefusal(db, FREE, { docket: "ENQ-2" })).toBeNull();
    expect(await mayOpenAttachment(db, LIMITED, "ENQ-1")).toBe(true);
    expect(await mayOpenAttachment(db, LIMITED, "ENQ-2")).toBe(false);
  });
});
