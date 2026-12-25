import { describe, expect, it } from "vitest";
import { costingLinks, extractNumericDocket } from "../../lib/tender/sync/costing";

describe("costing sheet refresh (laser-tender lib/costing.ts)", () => {
  it("reads the docket number as laser-tender did", () => {
    expect(extractNumericDocket("ENQ-12345")).toBe("12345");
    expect(extractNumericDocket("fno_77")).toBe("77");
    expect(extractNumericDocket(" 4321 ")).toBe("4321");
    expect(extractNumericDocket("LPIL/2026/123456/A")).toBe("2026"); // the first 4-6 digit run
    expect(extractNumericDocket("-")).toBeNull();
    expect(extractNumericDocket("abc")).toBeNull();
    expect(extractNumericDocket(null)).toBeNull();
  });

  const main = [
    ["Docket No", "Tender Type Name", "Attachment URL"],
    ["ENQ-100", "HT", "https://drive/a"],
    ["ENQ-100", "HT", "https://drive/a2"], // a repeated docket: the last row
    ["ENQ-200", "LT", "-"],
    ["", "LT", "https://drive/none"],
    ["ENQ-300", "LT", " https://drive/c "],
  ];
  const upload = [
    ["Timestamp", "TM", "Docket", "Link"],
    ["t", "TM1", "ENQ-100", "https://up/ignored"], // the main tab has it
    ["t", "TM2", "ENQ-200", "https://up/b"],
    ["t", "TM3", "ENQ-200", "https://up/b2"], // the first row
    ["t", "TM4", "ENQ-400"],
  ];

  it("main tab by header, last row; upload tab only for a docket the main tab lacks, first row", () => {
    expect([...costingLinks(main, upload)]).toEqual([["100", "https://drive/a2"], ["300", "https://drive/c"], ["200", "https://up/b"]]);
    expect(costingLinks([["Docket No", "Attachment URL"]], upload).size).toBe(0); // no main rows: nothing, the upload tab included
    expect(() => costingLinks([["Docket", "Link"], ["ENQ-1", "x"]])).toThrow(/docketno/);
  });
});
