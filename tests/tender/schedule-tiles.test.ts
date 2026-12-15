import { describe, expect, it } from "vitest";
import { freshDb } from "./costing/_db.ts";
import { scheduleTiles } from "../../lib/tender/schedule-tiles.ts";

describe("purchase enquiries by item schedule (Puja, 15-Dec-26)", () => {
  it("sums km and value at the price list's today price, per schedule and period; purchase only", async () => {
    const db = await freshDb();
    await db.query(`INSERT INTO sheet_snapshot (sheet_key, tab_name, row_no, data) VALUES
      ('CIRCULARS', 'price list', 4, '{"Item Code":"FA1","Item Level 3 Name":"LT POWER","PRICE LIST FOR TODAY":"100,000","PRICE LIST FOR TODAY- BELOW MOQ":"120000","MOQ (KM)":"5"}')`);
    await db.query(`INSERT INTO enquiry (docket_no, enquiry_category, enquiry_date, master) VALUES
      ('ENQ-1', 'Purchase', '2026-12-01', 'smartsheet'), ('ENQ-2', 'Purchase', '2026-08-01', 'smartsheet'), ('ENQ-3', 'Tender', '2026-12-01', 'smartsheet')`);
    await db.query(`INSERT INTO enquiry_item (docket_no, propose_erp_item, qty, unit, item_schedule) VALUES
      ('ENQ-1', 'CABLE @ FA1', 10, 'KMS', 'SCH A'), ('ENQ-1', 'CABLE @ FA1', 2000, 'MTR', 'SCH A'), ('ENQ-2', 'CABLE @ FA1', 6, 'KM', NULL), ('ENQ-3', 'CABLE @ FA1', 50, 'KM', 'SCH A')`);
    const tiles = await scheduleTiles(db, "2026-12-15");
    const a = tiles.find((t) => t.schedule === "SCH A")!;
    expect(a.m1).toEqual({ km: 12, value: 10 * 100000 + 2 * 120000, lines: 2, unpriced: 0 });
    const l3 = tiles.find((t) => t.schedule === "LT POWER")!;
    expect(l3.m1.km).toBe(0);
    expect(l3.m6.km).toBe(6);
    expect(l3.y1.value).toBe(600000);
  });
});

describe("tq-schedule-lines (a tile opened)", () => {
  it("its SQL runs and gives one row per purchase line with the periods it falls in", async () => {
    const { TABLES } = await import("../../lib/tables/defs.ts");
    const db = await freshDb();
    await db.query(`INSERT INTO enquiry (docket_no, enquiry_category, enquiry_date, master) VALUES ('ENQ-9', 'Purchase', (now() AT TIME ZONE 'Asia/Kolkata')::date - 3, 'smartsheet')`);
    await db.query(`INSERT INTO enquiry_item (docket_no, propose_erp_item, qty, unit, item_schedule) VALUES ('ENQ-9', 'CABLE @ FA1', 4, 'KM', 'SCH B')`);
    const src = (TABLES as unknown as Record<string, { source: () => { sql: string; values: unknown[] } }>)["tq-schedule-lines"].source();
    let n = 0;
    const rows = (await db.query(`SELECT * FROM ${src.sql.replace(/\?/g, () => `$${++n}`)}`, src.values as never)).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ schedule: "SCH B", km: 4, period: "1 month" });
    expect(rows[0].periodArr).toEqual(["1 year", "6 months", "1 month"]);
  });
});
