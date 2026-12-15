import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { realGtpRows } from "../../lib/gtp/compare.ts";
import { realPreview } from "../../lib/gtp/preview.ts";
import { isSheetFile, xlsxBlocks, xlsxBody } from "../../lib/gtp/xlsx.ts";

/** A workbook as an .xlsx file: rows of cells, with merges like "A2:A3". Invented names and numbers. */
function book(rows: (string | number | null)[][], merges: string[] = [], name = "GTP") {
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!merges"] = merges.map((m) => XLSX.utils.decode_range(m));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, name);
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
}

const GTP = book(
  [
    ["Test cable 1 kV"],
    ["Description", "Unit", "Guaranteed Value", null],
    [null, null, "Required", "Offered"],
    ["Conductor <b>size</b>", "sq mm", 95, 95],
    ["Reel dimensions", "mm", null, null],
    ["- Diameter", "mm", 1200, null],
    [],
    ["Second product"],
    ["Particulars", "Unit", "Offered"],
    ["Voltage", "kV", 11],
  ],
  ["A2:A3", "B2:B3", "C2:D2"],
);

describe("an Excel Real GTP (lib/gtp/xlsx.ts)", () => {
  it("is read into the same rows as a Word one: heading above the table, two-row merged header, sub-rows, a second table after an empty row", () => {
    expect(realGtpRows(xlsxBlocks(GTP))).toEqual([
      { product: "Test cable 1 kV", description: "Conductor <b>size</b>", unit: "sq mm", required: "95", offered: "95" },
      { product: "Test cable 1 kV", description: "Reel dimensions - Diameter", unit: "mm", required: "1200", offered: "" },
      { product: "Second product", description: "Voltage", unit: "kV", required: "", offered: "11" },
    ]);
  });

  it("previews as escaped HTML with the merged cells as spans, nothing from the file as markup", async () => {
    const body = xlsxBody(GTP);
    expect(body).toContain("<h3>Test cable 1 kV</h3>");
    expect(body).toContain('<td rowspan="2">Description</td>');
    expect(body).toContain('<td colspan="2">Guaranteed Value</td>');
    expect(body).toContain("Conductor &lt;b&gt;size&lt;/b&gt;");
    expect(body).not.toContain("<b>");
    const shown = await realPreview("GTP_LOT 1.xlsx", async () => GTP);
    expect("html" in shown && shown.html.includes("default-src 'none'") && shown.html.includes("Second product")).toBe(true);
    expect(await realPreview("broken.xlsx", async () => new Uint8Array([1, 2, 3]))).toMatchObject({ html: expect.any(String) }); // SheetJS reads junk as an empty sheet: an empty page, not an error
    expect(await realPreview("big.xlsx", async () => null)).toMatchObject({ status: 413 });
  });

  it("knows an Excel file by its name only", () => {
    expect(["a.xlsx", "A.XLS", "b.xlsm "].every(isSheetFile)).toBe(true);
    expect(["a.docx", "a.xlsx.pdf", "xlsx"].some(isSheetFile)).toBe(false);
  });
});
