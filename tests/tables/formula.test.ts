import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { Prisma } from "../../lib/generated/prisma/client.ts";
import type { RowsTableDef, SqlTableDef } from "../../lib/tables/defs.ts";
import { formatFormula, parseFormula } from "../../lib/tables/formula.ts";
import { formulaFor, limitTable } from "../../lib/tables/limit.ts";
import { defaultParams } from "../../lib/tables/params.ts";
import { fetchFacet, fetchRows } from "../../lib/tables/query.ts";
import { mayOpenAttachment, mayOpenDocket, ownRefusal } from "../../lib/tender/own.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { schemaSql } from "../tender/_schema.ts";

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
  let pg: PGlite, db: Db;
  const env = () => ({ since: new Date(), client: { $queryRaw: async (q: Prisma.Sql) => (await pg.query(q.text, q.values)).rows } }) as never;
  const LIMITED = { id: "u1", role: "viewer" }, FREE = { id: "u2", role: "viewer" }, DEV = { id: "u1", role: "developer" };
  const sql: SqlTableDef = {
    name: "t", title: "T", columns, defaultSort: null, defaultSize: 10, defaultOrder: Prisma.sql`"km"`, tiebreak: Prisma.sql`"km"`, stats: [{ label: "All", sql: Prisma.sql`count(*)` }],
    source: () => Prisma.sql`(SELECT * FROM (VALUES ('Open', '2026-01-01', 1::float8, true), ('Closed', '2026-02-01', 2::float8, false)) v("status", "due", "km", "ok")) t`,
  };
  const rows: RowsTableDef = { name: "r", title: "R", columns, defaultSort: null, defaultSize: 10, rows: async () => [{ status: "Open", due: "2026-01-01", km: 1, ok: true }, { status: "Closed", due: "2026-02-01", km: 2, ok: false }] };

  beforeAll(async () => {
    pg = new PGlite();
    await pg.exec(schemaSql());
    db = { query: (t, p) => pg.query(t, p as unknown[]) } as Db;
    expect(await formulaFor(db, LIMITED, "tq-enquiries")).toBeNull(); // before the migration: nobody is limited
    await pg.exec(`CREATE TABLE table_formula (user_id text, table_name text, formula text)`);
    await pg.query(`INSERT INTO table_formula VALUES ('u1', 'tq-enquiries', '[' || 'partyName' || '] CONTAINS "ENQ-1"')`);
    for (const d of ["ENQ-1", "ENQ-2"]) {
      await pg.query(`INSERT INTO enquiry (docket_no, party_name, enquiry_date) VALUES ($1, 'P ' || $1, '2026-12-01')`, [d]);
      await pg.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber") VALUES ($1, now(), $1)`, [d]);
      await pg.query(`INSERT INTO attachment (docket_no, filename, kind, source, storage_path) VALUES ($1, 'Costing.xlsx', 'x', 'upload', 'a')`, [d]);
    }
  }, 120_000);

  it("leaves the table alone without a formula, and for a developer", async () => {
    expect(await limitTable(sql, null)).toBe(sql);
    expect(await formulaFor(db, FREE, "tq-enquiries")).toBeNull();
    expect(await formulaFor(db, DEV, "tq-enquiries")).toBeNull();
  });
  it("limits rows, counts, figures and filter choices, and the reader's own filter cannot widen it", async () => {
    for (const def of [sql, rows]) {
      const d = await limitTable(def, '[Status] IN ("Open")');
      const r = await fetchRows(d, defaultParams(d, "X"), env());
      expect([r.total, r.rows.map((x) => x.status)]).toEqual([1, ["Open"]]);
      if (def === sql) expect(r.stats?.[0].value).toBe(1);
      expect((await fetchRows(d, { ...defaultParams(d, "X"), filters: { status: ["Closed"] } }, env())).total).toBe(0);
      expect((await fetchFacet(d, "status", defaultParams(d, "X"), "", 0, env())).options.map((o) => o.value)).toEqual(["", "Open"]);
    }
  });
  it("shows no rows when the formula no longer fits the table", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const def of [sql, rows]) for (const f of ['[Gone] IN ("a")', ""]) {
      const d = await limitTable(def, f);
      expect((await fetchRows(d, defaultParams(d, "X"), env())).total).toBe(0);
    }
    quiet.mockRestore();
  });
  it("closes the dockets and files the Enquiries formula hides", async () => {
    expect(await mayOpenDocket(db, LIMITED, "ENQ-1")).toBe(true);
    expect(await mayOpenDocket(db, LIMITED, "ENQ-2")).toBe(false);
    expect(await mayOpenDocket(db, FREE, "ENQ-2")).toBe(true);
    expect((await ownRefusal(db, LIMITED, { docket: "ENQ-2" }))?.status).toBe(403);
    for (const f of (await pg.query<{ id: string; docket_no: string }>(`SELECT id::text, docket_no FROM attachment`)).rows)
      expect(await mayOpenAttachment(db, LIMITED, f.id)).toBe(f.docket_no === "ENQ-1");
  });
});
