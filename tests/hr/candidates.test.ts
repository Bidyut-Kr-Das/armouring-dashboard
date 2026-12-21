import { describe, expect, it } from "vitest";
import { candidateFromRow, columnLetter, parseScheduleDate, phoneKeys } from "../../lib/hr/candidates.ts";

describe("parseScheduleDate", () => {
  it("reads the sheet's date spellings", () => {
    expect(parseScheduleDate("12/20/2021")).toBe("2021-12-20");
    expect(parseScheduleDate("5/9/2022")).toBe("2022-05-09");
    expect(parseScheduleDate("19-MAY-25")).toBe("2025-05-19");
    expect(parseScheduleDate("26-FEBRUARY-24")).toBe("2024-02-26");
    expect(parseScheduleDate("24TH AUG, 2023")).toBe("2023-08-24");
    expect(parseScheduleDate("29th Sept, 2023")).toBe("2023-09-29");
  });
  it("leaves out a date without a year, text and impossible days", () => {
    expect(parseScheduleDate("13TH JUNE")).toBeNull();
    expect(parseScheduleDate("  ")).toBeNull();
    expect(parseScheduleDate("2/30/2024")).toBeNull();
    expect(parseScheduleDate("call later")).toBeNull();
  });
});

describe("candidateFromRow", () => {
  const header = ["", "INTERVIEW CALL STATUS", "Source", "CATEGORY-B"];
  const row = (cat: string) => {
    const r = Array<string>(40).fill("");
    Object.assign(r, { 0: " MARKETING", 1: "WALK IN", 2: "NAUKRI", 3: cat, 7: "Asha Roy", 9: "9830012345", 12: "7.5", 19: "B.tech", 20: "Mba", 35: "19-MAY-25", 38: "NOT SUITABLE" });
    return r;
  };
  it("maps Laser's row, the CV link as its first attachment", () => {
    const c = candidateFromRow(row("laser"), 12, header, "https://drive.google.com/file/d/abc/view")!;
    expect(c).toMatchObject({ sheetRow: 12, profile: "MARKETING", callStatus: "WALK IN", company: "LASER", name: "Asha Roy", currentSalary: "7.5", highestEducation: "Mba", scheduleDate: "2025-05-19", status: "NOT SUITABLE" });
    expect(c.attachments).toEqual(["https://drive.google.com/file/d/abc/view"]);
    expect(c.sheetData).toMatchObject({ A: "MARKETING", "CATEGORY-B": "laser", H: "Asha Roy" });
  });
  it("skips other companies and empty rows", () => {
    expect(candidateFromRow(row("VALVES"), 2, header, null)).toBeNull();
    expect(candidateFromRow(["", "", "", "LASER"], 3, header, null)).toBeNull();
  });
});

describe("helpers", () => {
  it("columnLetter", () => expect([0, 25, 26, 37].map(columnLetter)).toEqual(["A", "Z", "AA", "AL"]));
  it("phoneKeys keeps each number's last 10 digits", () => expect(phoneKeys("9836116930\n  91 33 9836116930, +91 98300 12345")).toEqual(["9836116930", "9830012345"]));
});
