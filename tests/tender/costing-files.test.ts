import { describe, expect, it } from "vitest";
import { pickCostingFile } from "../../lib/tender/costing-files";

describe("costing files from the office share (laser-tender services/costingFileFinder.mjs)", () => {
  it("picks the docket's file as laser-tender's folder walk did", () => {
    const paths = [
      "2024-25/A/COSTING_12345 final.xlsx",
      "2025-26/B/12345 cost sheet.xls",
      "2025-26/B/costing_112345.xlsx", // another number
      "2025-26/B/involvement_12345.xlsx", // no "cost"
      "2025-26/B/costing_12345.pdf",
      "2026-27/C/Costing-12345.xlsx",
    ];
    // the docket's first year folder holds only a loose name, its second an exact one
    expect(pickCostingFile("ENQ-12345-25-26", paths)).toBe("2026-27/C/Costing-12345.xlsx");
    // no exact name in the year folders: the loose one there, not the exact one elsewhere
    expect(pickCostingFile("ENQ-12345-25-26", paths.slice(0, 5))).toBe("2025-26/B/12345 cost sheet.xls");
    // nothing in the year folders, or no year on the docket: the whole share, exact first
    expect(pickCostingFile("ENQ-12345-21-22", paths)).toBe("2024-25/A/COSTING_12345 final.xlsx");
    expect(pickCostingFile("12345", paths.slice(1))).toBe("2026-27/C/Costing-12345.xlsx");
    expect(pickCostingFile("ENQ-12345", ["2019-20\\X\\costing_12345.xlsx"])).toBe("2019-20\\X\\costing_12345.xlsx");
    expect(pickCostingFile("ENQ-2345", paths)).toBeNull();
    expect(pickCostingFile("-", paths)).toBeNull();
  });
});
