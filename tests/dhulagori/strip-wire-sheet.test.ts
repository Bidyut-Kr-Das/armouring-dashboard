import { describe, expect, it } from "vitest";
import { parseStripWire, sizeText } from "../../lib/dhulagori/lot-sheet";

// The lot sheet's "Strip-Wire Count (MD to fill)" tab as it stands on 18-Dec-26 (headings and cell text as the Sheets API gives them).
const HEAD = ["Item", "Armour (ERP BOM)", "No. of strips / wires (MD to fill)", "Wire / strip size – Normal (mm) (MD to fill)", "Wire / strip size – IS (mm) (MD to fill)"];

describe("P13 (MD 17-Dec-26): the app reads count, Normal size and IS size from the Strip-Wire Count tab", () => {
  it("reads the three columns by their headings", () => {
    const sw = parseStripWire([
      HEAD,
      ["3 CORE X 300 SQ. MM. AL/ARM - WIRE (XLPE) - 11 KV", "STEEL WIRE 3.15 MM", "56", "– (size in ERP BOM)", "– (size in ERP BOM)"],
      ["1 CORE X 185 SQ. MM. AL./ARM (XLPE) - 33 KV", "ALUMINIUM WIRE", "38", "2.42", "2.52"],
      ["1 CORE X 70 SQ. MM AL/ARD ( XLPE )", "ALUMINIUM WIRE", "25", "2.00", "2.14"],
      ["1 CORE X 630 SQ. MM. AL/ARM (XLPE) - 33 KV", "ALUMINIUM WIRE", "66", "3.35", "3.53"],
      ["2 CORE X 4 SQ. MM. CU/ARD - WIRE (PVC)", "STEEL WIRE 1.40 MM", "20", "", "– (size in ERP BOM)"],
      ["4 CORE X 6 SQ. MM. ALU/ARD - WIRE (PVC)", "STEEL WIRE 1.40 MM", "", "– (size in ERP BOM)", "– (size in ERP BOM)"],
    ]);
    expect(sw.counts).toEqual({
      "3 CORE X 300 SQ. MM. AL/ARM - WIRE (XLPE) - 11 KV": 56,
      "1 CORE X 185 SQ. MM. AL./ARM (XLPE) - 33 KV": 38,
      "1 CORE X 70 SQ. MM AL/ARD ( XLPE )": 25,
      "1 CORE X 630 SQ. MM. AL/ARM (XLPE) - 33 KV": 66,
      "2 CORE X 4 SQ. MM. CU/ARD - WIRE (PVC)": 20,
    });
    expect(sw.sizes).toEqual({
      "1 CORE X 185 SQ. MM. AL./ARM (XLPE) - 33 KV": { normal: "2.42", is: "2.52" },
      "1 CORE X 70 SQ. MM AL/ARD ( XLPE )": { normal: "2", is: "2.14" },
      "1 CORE X 630 SQ. MM. AL/ARM (XLPE) - 33 KV": { normal: "3.35", is: "3.53" },
    });
  });
  it("a sheet without the size columns gives counts only", () => {
    const sw = parseStripWire([HEAD.slice(0, 3), ["X", "ALUMINIUM WIRE", "20"]]);
    expect(sw).toEqual({ counts: { X: 20 }, sizes: {} });
  });
  it("size text: figures only", () => {
    expect([sizeText("2.50"), sizeText("4 x 0.80"), sizeText("4×0.6 mm"), sizeText("– (size in ERP BOM)"), sizeText("")]).toEqual(["2.5", "4×0.8", "4×0.6", null, null]);
  });
});
