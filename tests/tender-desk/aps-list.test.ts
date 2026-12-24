import { describe, expect, test } from "vitest";
import { apsCsv, apsListTo, apsText, istStamp, type ApsRow } from "../../lib/tender-desk/aps-list.ts";

// The CSV of tenders waiting for APS and the words sent with it (user, 24-Dec-26). Pure; the sending itself is tested on
// a database in auto-app-run.test.ts. Every tender here is invented.
const row = (o: Partial<ApsRow> = {}): ApsRow => ({ referenceNo: "GEM/2026/B/1000001", organization: "Example Power Utility", deadline: new Date("2026-12-24T09:30:00Z"), tenderBrief: "3 core 185 sq mm XLPE cable", totalQuantity: "12000", quantity: null, ...o });
const lines = (rows: ApsRow[]) => apsCsv(rows).replace(/^\uFEFF/, "").trimEnd().split("\r\n");

describe("the list of tenders waiting for APS, as a CSV", () => {
  test("one line a tender under the five headings, the deadline in Indian time", () => {
    expect(lines([row()])).toEqual(['"Tender ID","Organisation","Deadline","Item","Quantity"', '"GEM/2026/B/1000001","Example Power Utility","24-Dec-26 15:00","3 core 185 sq mm XLPE cable","12000"']);
  });

  test("a spreadsheet opens it as UTF-8: it starts with the mark and ends each line with CR LF", () => {
    const csv = apsCsv([row()]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv.endsWith('"12000"\r\n')).toBe(true);
  });

  test("words with commas, quotes and line breaks stay in their cell, on one line", () => {
    expect(lines([row({ tenderBrief: 'Cable, 1.1 kV "armoured"\n  as per the schedule' })])[1]).toContain('"Cable, 1.1 kV ""armoured"" as per the schedule"');
  });

  test("a cell that starts like a formula is made plain text: a tender's words come from a portal", () => {
    const l = lines([row({ organization: '=HYPERLINK("http://example.test","x")', tenderBrief: "+91 cable", quantity: "@sum", totalQuantity: " " })])[1];
    expect(l).toContain(`"'=HYPERLINK(""http://example.test"",""x"")"`);
    expect(l).toContain(`"'+91 cable"`);
    expect(l).toContain(`"'@sum"`);
  });

  test("the quantity is the total when it is given, else the tender's own; what is missing stays empty", () => {
    expect(lines([row({ totalQuantity: "", quantity: "500 m" })])[1].endsWith(',"500 m"')).toBe(true);
    expect(lines([row({ organization: null, deadline: null, tenderBrief: null, totalQuantity: null })])[1]).toBe('"GEM/2026/B/1000001","","","",""');
  });

  test("midnight in India is 00:00 of the new day", () => {
    expect(istStamp(new Date("2026-12-23T18:30:00Z"))).toBe("24-Dec-26 00:00");
  });
});

describe("the words sent with the list", () => {
  test("how many wait, how many the automatic APP just set, and where to decide", () => {
    expect(apsText(12, 3, "https://app.example.test")).toBe("*Tenders waiting for APS*\n\n12 tenders have APP yes and wait for APS; 3 set by the automatic APP just now. The list is attached.\n\nDecide: https://app.example.test/tender-desk/decide");
    expect(apsText(1, 0, "https://app.example.test")).toContain("1 tender has APP yes and waits for APS. The list is attached.");
  });

  test("the saved people are user ids; anything else saved is nobody", () => {
    expect(apsListTo(["a", "", 3, "b"])).toEqual(["a", "b"]);
    expect([apsListTo(null), apsListTo("a"), apsListTo({ a: 1 })]).toEqual([[], [], []]);
  });
});
