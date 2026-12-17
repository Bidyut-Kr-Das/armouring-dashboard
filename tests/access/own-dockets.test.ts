import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { COSTING_COLUMNS, isCostingField, isCostingFile, OWN_TABLES, ownMayCall, ownMayOpen, ownNameOf } from "../../lib/access/own-dockets.ts";
import type { Prisma } from "../../lib/generated/prisma/client.ts";
import { TABLES, type SqlTableDef, type TableDef } from "../../lib/tables/defs.ts";
import { handleFacets, handleRows } from "../../lib/tables/handlers.ts";
import { ownTable } from "../../lib/tables/own.ts";
import { defaultParams } from "../../lib/tables/params.ts";
import { fetchFacet, fetchRows } from "../../lib/tables/query.ts";
import { mayOpenAttachment, mayOpenDocket, ownRefusal } from "../../lib/tender/own.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { schemaSql } from "../tender/_schema.ts";

// People kept to the dockets allocated to them (user, 17-Dec-26).
const PRITIKANA = { email: "LaserEntry.Eight@gmail.com" }, OTHER = { email: "someone@laserpowerinfra.com" };
let pg: PGlite, db: Db;
const env = () => ({ client: { $queryRaw: async (q: Prisma.Sql) => (await pg.query(q.text, q.values)).rows } }) as never;

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(schemaSql());
  db = { query: (t, p) => pg.query(t, p as unknown[]) } as Db;
  for (const [d, who] of [["ENQ-1", "PRITIKANA"], ["ENQ-2", "TASHMITA"], ["ENQ-3", "TASHMITA, Pritikana"], ["ENQ-4", null]]) {
    await pg.query(`INSERT INTO enquiry (docket_no, party_name, enquiry_date) VALUES ($1, 'P ' || $1, '2026-12-01')`, [d]);
    await pg.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "allocatedTo", "cvaValue") VALUES ($1, now(), $1, $2, '77')`, [d, who]);
    await pg.query(`INSERT INTO attachment (docket_no, filename, kind, source, storage_path) VALUES ($1, 'Spec.pdf', 'x', 'upload', 'a'), ($1, 'Costing_1_P.xlsx', 'x', 'upload', 'b')`, [d]);
  }
}, 120_000);

describe("people kept to the dockets allocated to them", () => {
  it("knows them by their sign-in email", () => {
    expect(ownNameOf(PRITIKANA.email)).toBe("PRITIKANA");
    expect(ownNameOf(OTHER.email)).toBeNull();
    expect(ownNameOf(null)).toBeNull();
  });

  it("opens the Enquiry desk and its documents, nothing else", () => {
    for (const p of ["/enquiry", "/enquiry/enquiries", "/enquiry/docket/ENQ-1", "/api/enquiry/attachment", "/api/gtp/auto"]) expect(ownMayOpen(p)).toBe(true);
    for (const p of ["/quotation", "/enquiry/schedules", "/enquiry/edit/ENQ-1", "/marketing", "/flow/profit", "/api/enquiry/costing-compare", "/api/enquiry/cost-run", "/api/enquiry/price-move", "/api/costing-run/1/sheet"]) expect(ownMayOpen(p)).toBe(false);
    expect(ownMayCall("/api/tables/tq-enquiries")).toBe(true);
    expect(ownMayCall("/api/auth/session")).toBe(true);
    for (const p of ["/api/assistant", "/api/assistant/ai", "/api/mcp"]) expect(ownMayCall(p)).toBe(false);
  });

  it("tells costing files and fields from the rest", () => {
    for (const f of ["Costing_22_X.xlsx", "BOM 12.pdf", "rate sheet.xlsx"]) expect(isCostingFile(f)).toBe(true);
    for (const f of ["Spec.pdf", "Bombay tender.pdf", "GTP - ENQ-1.pdf"]) expect(isCostingFile(f)).toBe(false);
    for (const f of ["MFG%", "PROF%", "Intt %", "SPECIAL VALUE ADITION %", "Interest % (Marketing Team)", "ACTUAL LG %", "freight"]) expect(isCostingField(f)).toBe(true);
    for (const f of ["AI-generated CSD (status)", "Price Basis", "Enquiry Status (Acc Holder)", "QTY", "Quotation No. (Dipankar)"]) expect(isCostingField(f)).toBe(false);
  });

  it("gives his enquiries only, without a costing column or file", async () => {
    const def = ownTable(TABLES["tq-enquiries"], "PRITIKANA") as SqlTableDef;
    for (const c of def.columns) { expect(COSTING_COLUMNS.has(c.key)).toBe(false); expect(COSTING_COLUMNS.has(c.note ?? "")).toBe(false); }
    const { rows, total, stats } = await fetchRows(def, defaultParams(def, "FLOW", ""), env()) as { rows: Record<string, unknown>[]; total: number; stats?: unknown[] };
    expect(total).toBe(2);
    expect(rows.map((r) => r.docketNumber).sort()).toEqual(["ENQ-1", "ENQ-3"]);
    expect(stats).toHaveLength(5); // the two price-move figures are costing
    for (const r of rows) {
      expect(String(r.attachmentFiles)).toContain("Spec.pdf");
      expect(String(r.attachmentFiles)).not.toContain("Costing");
      for (const k of COSTING_COLUMNS) expect(r).not.toHaveProperty(k);
    }
  });

  it("runs every table they read, in full definition order", async () => {
    for (const name of Object.keys(OWN_TABLES).filter((n) => OWN_TABLES[n])) {
      const def = ownTable(TABLES[name as keyof typeof TABLES], "PRITIKANA")!;
      const r = await fetchRows(def, defaultParams(def, "FLOW", "none"), env()) as { rows: Record<string, unknown>[] };
      const col = OWN_TABLES[name];
      if (col && col in (r.rows[0] ?? {})) for (const x of r.rows) expect(["ENQ-1", "ENQ-3"]).toContain(x[col]);
    }
    const files = ownTable(TABLES["tq-docket-attachments"], "PRITIKANA")!;
    expect((await fetchRows(files, defaultParams(files, "FLOW", ""), env())).total).toBe(2);
  }, 60_000);

  it("closes every other table, and costing columns as filters, over the API", async () => {
    const deps = { env: async () => env(), fetchRows, fetchFacet, role: async () => "user", narrow: async (d: TableDef) => ownTable(d, "PRITIKANA") };
    expect(ownTable(TABLES["tq-quotations"], "PRITIKANA")).toBeNull();
    expect((await handleRows("tq-costing-diff", new URLSearchParams("machine=FLOW"), deps)).status).toBe(404);
    expect((await handleFacets("tq-enquiries", new URLSearchParams("machine=FLOW&column=cvaValue"), deps)).status).toBe(400);
    const facet = await (await handleFacets("tq-enquiries", new URLSearchParams("machine=FLOW&column=partyName"), deps)).json();
    expect(JSON.stringify(facet)).toContain("P ENQ-1");
    expect(JSON.stringify(facet)).not.toContain("P ENQ-2");
  });

  it("opens his own dockets and files only; everyone else as before", async () => {
    expect(await mayOpenDocket(db, PRITIKANA, "ENQ-3")).toBe(true);
    expect(await mayOpenDocket(db, PRITIKANA, "ENQ-2")).toBe(false);
    expect(await mayOpenDocket(db, PRITIKANA, "ENQ-4")).toBe(false);
    expect(await mayOpenDocket(db, OTHER, "ENQ-2")).toBe(true);
    const ids = (await pg.query<{ id: string; docket_no: string; filename: string }>(`SELECT id::text, docket_no, filename FROM attachment`)).rows;
    for (const f of ids) expect(await mayOpenAttachment(db, PRITIKANA, f.id)).toBe(["ENQ-1", "ENQ-3"].includes(f.docket_no) && f.filename === "Spec.pdf");
    expect((await ownRefusal(db, PRITIKANA, { docket: "ENQ-2" }))?.status).toBe(403);
    expect((await ownRefusal(db, PRITIKANA, { record: "nope" }))?.status).toBe(403);
    expect((await ownRefusal(db, PRITIKANA, {}))?.status).toBe(403);
    expect(await ownRefusal(db, PRITIKANA, { docket: "ENQ-1" })).toBeNull();
    expect(await ownRefusal(db, OTHER, {})).toBeNull();
  });
});
