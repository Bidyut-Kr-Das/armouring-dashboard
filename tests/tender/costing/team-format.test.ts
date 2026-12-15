import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { teamFormatWorkbook } from "../../../lib/tender/costing/team-format.ts";
import { parseTeamSheet } from "../../../lib/tender/costing/team-sheet.ts";
import type { CostingRunView } from "../../../lib/tender/costing/run.ts";

const rm = (rm_name: string, consumption: string, rate: string) => ({ rm_name, consumption, rate, unit: "kg", rate_date: null, amount: null, consumption_source: null, source_ref: null, formula: null });
const run = {
  id: "1", docket_no: "ENQ-1-25-26", revision: 2, status: "DRAFT", rm_rate_policy: "DAILY RM RATES", rm_base_date: "2026-12-15", created_by: "x", created_at: "2026-12-15 10:00",
  items: [{
    id: "9", it_code: "IT1", erp_item: "3.5 CORE X 300 SQ. MM. AL/ARD - STRIP (XLPE) @ FA1", qty: "5", unit: "KMS", bom_id: null, bom_match_note: null, rm_cost: null, drum_cost: "4000",
    freight: "500", ex_works: null, price_ex_gst: null, gst: null, price_incl_gst: null, warnings: [], pct: { mfg: 0.25, profit: 0.05, insp: 0.01, ttr: 0, gst: 0.18, extra: 0.02 },
    intt_pct: "3", va_pct: null, rm_rate_policy: null, rm_base_date: null, offer_basis: null, pv_formula: null, base_date_source: null, pv_terms: null, pv_index_rule: null, pv_ceiling_pct: null,
    rm: [rm("Alumimium", "2400", "270"), rm("LT-XLPE", "300", "171"), rm("Galvanised Steel Flat Strip", "900", "92"), rm("Unobtainium", "2", "10"), rm("Copper Tape -50X0.040", "100", "1386")],
  }],
} as unknown as CostingRunView;

describe("AI costing in the costing team's format (Puja, 15-Dec-26)", () => {
  it("fills the template's own columns and formulas, so the team's sheet reader reads it back", async () => {
    const { buffer, notes } = await teamFormatWorkbook(run);
    const parsed = parseTeamSheet(buffer);
    expect(parsed.items[0]).toMatchObject({ itemCode: "FA1", qty: 5 });
    const names = parsed.items[0].rms.map((r) => r.name.toUpperCase());
    expect(names).toEqual(expect.arrayContaining(["ALUMIMIUM", "LT-XLPE"]));
    expect(notes.join("\n")).toMatch(/Unobtainium.*OTHER RM COST/);
    expect(notes.join("\n")).not.toMatch(/Copper Tape/);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    expect(wb.getWorksheet("Sheet1")!.getCell("J2").value).toBe("Alumimium"); // Conductor layer block
    expect(wb.getWorksheet("AUTO CALCULATION SHEET (2)")!.getCell("DA4").value).toBe(20);
    expect(wb.getWorksheet("AUTO CALCULATION SHEET (2)")!.getCell("CL4").value).toMatchObject({ formula: "SUMPRODUCT($N$3:$CF$3,N4:CF4)+CK4+DA4" });
  });
});
