import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { COST_COPY, COST_ORIGINAL, fetchCostGrid, withNewRows } from "../../lib/tender/sync/cost-copy";
import { parseTeamSheet } from "../../lib/tender/costing/team-sheet";
import config from "../../lib/tender/sync/sheets.config.json" with { type: "json" };

describe("Cost form read from Claude's copy (user 25-Dec-26)", () => {
  const head = ["Timestamp", "Paste TM No.", "ENQ Docket No", "Upload Costing Sheet"];
  const copy = [head, ["t1", "", "ENQ-1", "https://docs.google.com/spreadsheets/d/MERGED/edit"], ["t2", "", "ENQ-1", "https://docs.google.com/spreadsheets/d/MERGED/edit"]];
  const original = [head, ["t1", "", "ENQ-1", "https://drive/old1"], ["t2", "", "ENQ-1", "https://drive/old2"], ["t3", "", "ENQ-2", "https://drive/new"]];

  it("keeps the copy's rows and adds only the original's rows past the copy", () => {
    expect(withNewRows(copy, original)).toEqual([...copy, ["t3", "", "ENQ-2", "https://drive/new"]]);
    expect(withNewRows(copy, original.slice(0, 2))).toEqual(copy); // original shorter: the copy alone
    expect(withNewRows([], original)).toEqual(original); // copy empty: the original
  });

  it("reads both sheets; one failing leaves the other", async () => {
    const ok = await fetchCostGrid(async (id) => (id === COST_COPY.spreadsheetId ? copy : original));
    expect(ok.length).toBe(4);
    const copyOnly = await fetchCostGrid(async (id) => { if (id === COST_ORIGINAL.spreadsheetId) throw new Error("no"); return copy; });
    expect(copyOnly).toEqual(copy);
    await expect(fetchCostGrid(async () => { throw new Error("no"); })).rejects.toThrow(/not read/);
  });

  it("COST_UPLOAD snapshots the copy with the original as appendFrom", () => {
    const s = (config.googleSheets as { key: string; spreadsheetId: string; appendFrom?: string }[]).find((x) => x.key === "COST_UPLOAD")!;
    expect(s.spreadsheetId).toBe(COST_COPY.spreadsheetId);
    expect(s.appendFrom).toBe(COST_ORIGINAL.spreadsheetId);
  });

  it("a merged costing is read from its highest revision tab", () => {
    const tab = (exw: number) => XLSX.utils.aoa_to_sheet([
      ["Sheet header"], [],
      ["", "", "", "", "", "", ""],
      ["DOCKET NO.", "BASE DATE", "ITEM CODE", "PROPOSE ERP ITEM NAME", "PROJECT / REFERENCE", "EX-WORKS (PER KM)", "QTY"],
      [],
      ["ENQ-1", "", "FC1", "ACSR ZEBRA", "KMTL", exw, 10],
      ["", "", "", "", "", "TOTAL = "],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, tab(100), "Sheet 1 – R0 COSTING");
    XLSX.utils.book_append_sheet(wb, tab(200), "Sheet 2 – R1 COSTING");
    const sheet = parseTeamSheet(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
    expect(sheet.tab).toBe("Sheet 2 – R1 COSTING");
    expect(sheet.items[0].exWorks).toBe(200);
  });
});
