import { describe, expect, it } from "vitest";
import { COLUMNS, fromSheet, matchKey, parseCsv, sheetRows } from "../../lib/logistics/delivery-sheet.ts";

const head = COLUMNS.map(([h]) => h).join(",");
const line = (cells: Record<number, string>) => COLUMNS.map((_, i) => cells[i] ?? "").map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(",");

describe("delivery sheet", () => {
  it("reads quoted cells with commas, quotes and line breaks", () => {
    expect(parseCsv('a,"b, c","say ""hi""\nthere"\r\nx,y,z')).toEqual([["a", "b, c", 'say "hi"\nthere'], ["x", "y", "z"]]);
  });
  it("maps every column by position and keeps the extra ones as written", () => {
    const csv = `,,total\n${head}\n${line({ 0: "UNLOADING", 2: "LP26Y-1", 3: "15-Dec-26", 8: "L-1", 12: "CABLE", 13: "20 DRUMS", 17: "11/08/2025", 22: "4000 + 18 %", 23: "1ST TIME", 33: "Received" })}`;
    const rows = sheetRows(parseCsv(csv));
    if ("error" in rows) throw new Error(rows.error);
    const s = fromSheet(rows[0]);
    expect(s.row).toMatchObject({ invoiceNo: "LP26Y-1", vehicleReachedOn: "2025-08-11", drums: 20 });
    expect(s.extra).toMatchObject({ extraCharges: "UNLOADING", totalAmount: "4000 + 18 %", rateRemarks: "1ST TIME", handoverRemarks: "Received", fileNo: null });
    expect(matchKey(s.row)).toBe("LP26Y-1|L-1|CABLE|20|2026-12-15");
  });
  it("stops on a moved column", () => {
    const bad = head.replace("TOTAL AMOUNT", "AMOUNT TOTAL");
    expect(sheetRows(parseCsv(`${bad}\n${line({ 2: "X" })}`))).toHaveProperty("error");
  });
});
