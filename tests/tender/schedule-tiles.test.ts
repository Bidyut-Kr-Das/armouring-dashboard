import { describe, expect, it } from "vitest";
import { freshDb } from "./costing/_db.ts";
import { scheduleTiles } from "../../lib/tender/schedule-tiles.ts";

/** The plant tables the company-interest colour reads (Club & Run orders, machine speeds): not in the tender test schema. */
async function withPlant(db: Awaited<ReturnType<typeof freshDb>>) {
  await db.query(`CREATE TABLE IF NOT EXISTS machine_speeds (machine_code text PRIMARY KEY, stage text, km_per_day float8 NOT NULL)`);
  await db.query(`CREATE TABLE IF NOT EXISTS kgp_orders (prod_order text PRIMARY KEY, cable text, finish_bal_km float8, on_hold boolean NOT NULL DEFAULT false)`);
  return db;
}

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
    const db = await withPlant(await freshDb());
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

describe("company interest per schedule (Puja, 15-Dec-26)", () => {
  it("profit from VA %, load from Club & Run open km over the slowest step; no Club & Run order = capacity not recorded", async () => {
    const { scheduleFitSql } = await import("../../lib/tender/schedule-fit.ts");
    const db = await withPlant(await freshDb());
    await db.query(`INSERT INTO sheet_snapshot (sheet_key, tab_name, row_no, data) VALUES
      ('CIRCULARS', 'price list', 4, '{"Item Code":"FA1","Item Name":"CABLE A","Item Level 3 Name":"LT POWER","PRICE LIST FOR TODAY":"100000","proposed VA %":"25"}'),
      ('CIRCULARS', 'price list', 5, '{"Item Code":"FB1","Item Name":"CABLE B","Item Level 3 Name":"RAILWAY","PRICE LIST FOR TODAY":"100000","proposed VA %":"10"}')`);
    await db.query(`INSERT INTO enquiry (docket_no, enquiry_category, enquiry_date, master) VALUES ('ENQ-1', 'Purchase', '2026-12-01', 'smartsheet')`);
    await db.query(`INSERT INTO enquiry_item (docket_no, propose_erp_item, qty, unit) VALUES ('ENQ-1', 'CABLE A @ FA1', 10, 'KM'), ('ENQ-1', 'CABLE B @ FB1', 10, 'KM')`);
    await db.query(`INSERT INTO machine_speeds (machine_code, stage, km_per_day) VALUES ('L1', 'LAYING', 10), ('A1', 'ARMOURING', 4), ('A2', 'ARMOURING', 6), ('I1', 'INSULATION', 1)`);
    await db.query(`INSERT INTO kgp_orders (prod_order, cable, finish_bal_km) VALUES ('P1', 'CABLE A', 50)`);
    const rows = (await db.query(scheduleFitSql("'2026-12-15'::date"))).rows as Record<string, unknown>[];
    const lt = rows.find((r) => r.schedule === "LT POWER")!;
    expect(lt.profit).toBeCloseTo((10 * 100000 * 25) / 125);
    expect(lt.loadDays).toBe(5); // 50 km / 10 km a day (laying and armouring both 10; insulation core km left out)
    expect(lt).toMatchObject({ profitTier: "High", loadTier: "Low", fit: "Best fit" });
    expect(rows.find((r) => r.schedule === "RAILWAY")).toMatchObject({ fit: "Capacity not recorded" });
  });
});
