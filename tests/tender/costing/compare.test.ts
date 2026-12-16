import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { parseTeamSheet } from "../../../lib/tender/costing/team-sheet.ts";
import { compareCosting, type AiItem } from "../../../lib/tender/costing/compare.ts";
import { compareCostings, costingCompareInfo, driveFileId } from "../../../lib/tender/costing-compare.ts";
import { PGlite } from "@electric-sql/pglite";
import type { Prisma } from "../../../lib/generated/prisma/client.ts";
import { TENDER_TABLES } from "../../../lib/tables/defs-tender.ts";
import { defaultParams } from "../../../lib/tables/params.ts";
import { fetchRows } from "../../../lib/tables/query.ts";
import type { Db } from "../../../lib/tender/sql.ts";
import { schemaSql } from "../_schema.ts";

const team = parseTeamSheet(fs.readFileSync(new URL("./fixtures/team-costing-22345.xlsx", import.meta.url)));

describe("costing team sheet vs AI costing (Puja, 15-Dec-26)", () => {
  it("reads Touhid's AUTO CALCULATION SHEET: item, price, % and each RM with its rate and weight", () => {
    expect(team.baseDate).toBe("2026-12-09");
    const it0 = team.items[0];
    expect(it0).toMatchObject({ itemCode: "FA2900008", exWorks: 197080, priceExGst: 197080, qty: 3, drumPerKm: 4437, rmTotal: 151596.44 });
    expect(it0.pct).toMatchObject({ mfg: 0.25, prof: 0, intt: 0.03, insp: 0.01 });
    expect(it0.rms.find((r) => r.name === "ALUMIMIUM ALLOY")).toMatchObject({ rate: 320.28, kg: 273 });
    expect(it0.rms).toHaveLength(5);
  });
  it("gives the price gap and its reasons, largest rupee effect first", () => {
    const ai: AiItem = {
      itCode: "IT001", itemCode: "FA2900008", erpName: "COVERED CONDUCTOR", priceExGst: 205000, exWorks: 205000, rmCost: 155000, drumPerKm: 4437, freight: 0,
      pct: { extra: 0, mfg: 0.25, prof: 0, intt: 0.03, insp: 0.01, ttr: 0 },
      rms: [{ name: "ALUMINIUM ALLOY", kg: 273, rate: 330 }, { name: "Extruded semiconductive", kg: 46, rate: 235 }, { name: "HT-XLPE", kg: 123, rate: 171 },
        { name: "UV & Track Resistant XLPE", kg: 92, rate: 270 }, { name: "Water Tight Compound", kg: 16, rate: 190 }],
    };
    const cmp = compareCosting([ai], team.items);
    expect(cmp.items).toHaveLength(1);
    expect(cmp.items[0].reasons[0].what).toContain("ALUMINIUM ALLOY rate 330 vs 320.28");
    expect(cmp.items[0].reasons[0].rsPerKm).toBe(2654);
    expect(cmp.summary).toContain("AI 2,05,000 vs team 1,97,080");
    expect(cmp.maxAbsDiffPct).toBeCloseTo(0.0402, 3);
  });
  it("pairs RMs the two sheets name differently by their weight", () => {
    const ai: AiItem = { itCode: "IT001", itemCode: "FA2900008", erpName: "X", priceExGst: 200000, exWorks: 200000, rmCost: 0, drumPerKm: 4437, freight: 0,
      pct: { extra: 0, mfg: 0.25, prof: 0, intt: 0.03, insp: 0.01, ttr: 0 },
      rms: [{ name: "AL-59", kg: 273, rate: 323 }, { name: "Extruded semiconductive", kg: 46, rate: 235 }, { name: "HT-XLPE", kg: 123, rate: 171 }, { name: "UV & Track Resistant XLPE", kg: 92, rate: 270 }, { name: "Water Tight Compound", kg: 16, rate: 190 }] };
    const r = compareCosting([ai], team.items).items[0].reasons;
    expect(r[0].what).toBe("AL-59 (team: ALUMIMIUM ALLOY) rate 323 vs 320.28 Rs/kg");
    expect(r.some((x) => x.what.includes("only in"))).toBe(false);
  });
  it("lists lines found on one side only", () => {
    const cmp = compareCosting([], team.items);
    expect(cmp.items[0].note).toContain("team sheet only");
  });
  it("pairs an item listed on several lines in order", () => {
    const [t] = team.items;
    const ai = (itCode: string, priceExGst: number) => ({ itCode, itemCode: t.itemCode, erpName: "X", priceExGst, exWorks: null, rmCost: null, drumPerKm: null, freight: null, pct: { extra: 0, mfg: 0, prof: 0, intt: 0, insp: 0, ttr: 0 }, rms: [] });
    const pairs = (a: number[], b: number[]) => compareCosting(a.map((p, i) => ai(`IT${i}`, p)), b.map((priceExGst) => ({ ...t, priceExGst }))).items.map((i) => [i.ai, i.team]);
    expect(pairs([1, 2], [10, 20])).toEqual([[1, 10], [2, 20]]);
    expect(pairs([1, 2], [10])).toEqual([[1, 10], [2, 10]]);
    expect(pairs([1], [10, 20])).toEqual([[1, 10], [null, 20]]);
  });
  it("compares one docket of any age on a click, and gives its differences to the window's table", async () => {
    const pg = new PGlite();
    await pg.exec(schemaSql());
    const db = pg as unknown as Db;
    await pg.exec(`INSERT INTO enquiry (docket_no, enquiry_date) VALUES ('ENQ-1', '2026-01-05'), ('ENQ-2', '2026-01-05');
      INSERT INTO sheet_snapshot (sheet_key, tab_name, row_no, data) VALUES ('COST_UPLOAD', 'Cost', 1, '{"ENQ Docket No":"enq-1","Upload Costing Sheet":"https://drive.google.com/open?id=abc"}');
      INSERT INTO costing_run (id, docket_no, revision) VALUES (1, 'ENQ-1', 1), (2, 'ENQ-2', 1);
      INSERT INTO item_costing (run_id, it_code, erp_item, price_ex_gst) VALUES (1, 'IT001', 'COVERED @ FA2900008', 205000);`);
    const bytes = fs.readFileSync(new URL("./fixtures/team-costing-22345.xlsx", import.meta.url));
    const run = (docket?: string) => compareCostings(db, { today: "2026-12-16", docket, download: async () => bytes });
    expect((await run()).compared).toBe(0); // the job takes the last month only
    expect(await costingCompareInfo(db, "ENQ-1")).toBeNull();
    expect(await run("ENQ-2")).toMatchObject({ compared: 0, errors: [] }); // no team sheet
    expect((await run("ENQ-1")).compared).toBe(1);
    expect((await run("ENQ-1")).compared).toBe(1); // again, at once
    expect(await costingCompareInfo(db, "ENQ-1")).toMatchObject({ status: "ok", gap: "Over 3%", stale: false, baseDate: "2026-12-09" });

    const def = TENDER_TABLES["tq-costing-diff"];
    const client = { $queryRaw: async <T,>(q: Prisma.Sql) => (await pg.query(q.text, q.values)).rows as T };
    const read = async (key: string) => (await fetchRows(def, { ...defaultParams(def, "FLOW"), key }, { client, since: new Date() })).rows;
    const rows = await read("ENQ-1");
    expect(rows[0]).toMatchObject({ line: "IT001", item: "FA2900008 - COVERED", auto: 205000, real: 197080, gap: 4.02 });
    expect(rows.length).toBeGreaterThan(5);
    expect(Math.abs(Number(rows[0].effect))).toBeGreaterThanOrEqual(Math.abs(Number(rows[1].effect)));
    expect(await read("ENQ-2")).toEqual([]);

    await pg.exec(`INSERT INTO costing_run (id, docket_no, revision) VALUES (3, 'ENQ-1', 2); INSERT INTO item_costing (run_id, it_code, erp_item) VALUES (3, 'IT001', 'COVERED @ FA2900008')`);
    expect((await costingCompareInfo(db, "ENQ-1"))?.stale).toBe(true);
    await run("ENQ-1");
    expect(await costingCompareInfo(db, "ENQ-1")).toMatchObject({ gap: "No price to compare", stale: false });
    expect((await read("ENQ-1"))[0]).toMatchObject({ auto: null, what: expect.stringContaining("no price"), effect: null });
    await pg.close();
  }, 60_000);
  it("reads the Drive id from both link shapes", () => {
    expect(driveFileId("https://drive.google.com/open?id=1HM4fyfptkZcdHOvHxNrvXvzbos9ahWCm")).toBe("1HM4fyfptkZcdHOvHxNrvXvzbos9ahWCm");
    expect(driveFileId("https://drive.google.com/file/d/abc-123/view")).toBe("abc-123");
  });
});
