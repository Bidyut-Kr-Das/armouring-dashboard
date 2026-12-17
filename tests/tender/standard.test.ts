import { describe, expect, it, vi } from "vitest";
import { bestTypeTest, CSD_RESULTS, firstChoiceLab, STANDARD_CSDS, standardCsd, testsNamedIn, TYPE_TEST_REPORTS } from "../../lib/tender/standard/index.ts";
import { standing, validity } from "../../lib/tender/standard/type-test-validity.ts";
import { STANDARD_TABLES } from "../../lib/tables/defs-standard.ts";

vi.mock("../../lib/db.ts", () => ({ db: { typeTestDetail: { findMany: async () => [] } } })); // what the AI read: type-test-read.test.ts

describe("standard CSDs", () => {
  it("has one drawing per item code, and says what is wrong where it does not match", () => {
    expect(new Set(STANDARD_CSDS.map((c) => c.code)).size).toBe(STANDARD_CSDS.length);
    for (const c of STANDARD_CSDS) {
      expect(CSD_RESULTS).toContain(c.result);
      expect(c.result === "Does not match").toBe(c.mismatch !== "");
      expect(c.source).toMatch(/^https:\/\/\S+$/);
      expect(c.url).toBe(c.shown === "none" ? null : `/api/enquiry/standard-csd?code=${c.code}`);
      if (c.result === "File does not open" || c.result === "Does not match") expect(["drawn", "none"]).toContain(c.shown); // the wrong file is never shown
    }
  });
  it("offers a line only a drawing that is of its item", () => {
    expect(standardCsd(" fa1300243 ")?.code).toBe("FA1300243");
    expect(standardCsd("FA0900201")?.shown).toBe("drawn"); // the file's title block is FA0900206: the app's own drawing instead
    expect(standardCsd("FA1500077")).toBeNull(); // AB cable, file lost: the app cannot draw it yet
    expect(standardCsd(null)).toBeNull();
  });
});

describe("title block", () => {
  it("writes the company's name over the old one, upright or turned", async () => {
    const { PDFDocument } = await import("pdf-lib");
    const { correctTitleBlock } = await import("../../lib/tender/standard/corrected.ts");
    const blank = await PDFDocument.create();
    blank.addPage([842, 595]);
    const bytes = await blank.save();
    for (const code of ["FC6400001", "FA0200110"]) {
      const out = await PDFDocument.load(await correctTitleBlock(code, bytes));
      expect(out.getPage(0).node.Resources()?.toString()).toContain("Font");
    }
    expect(await correctTitleBlock("FA1400064", bytes)).toBe(bytes); // the old name was not found in this file: left as it is
  });
});

describe("type test reports", () => {
  it("is valid 5 years from issue; up to 30-09-2022 by the Covid letter for one that ran out from 23-03-2020", () => {
    expect(validity("2022-07-11", null)).toEqual({ till: "2027-07-10", covidTill: null });
    expect(validity("2016-06-15", null)).toEqual({ till: "2021-06-14", covidTill: "2022-09-30" });
    expect(validity("2020-06-15", null)).toEqual({ till: "2025-06-14", covidTill: null }); // still valid after 30-09-2022: nothing to extend
    expect(validity("2014-06-15", null).covidTill).toBeNull(); // expired before the pandemic
    expect(validity(null, "2020-03-23")).toEqual({ till: "2020-03-23", covidTill: "2022-09-30" });
    expect(standing(validity("2016-06-15", null), "2022-09-30")).toBe("Valid only with Covid letter");
    expect(standing(validity("2016-06-15", null), "2022-10-01")).toBe("Expired");
    expect(standing(validity("2019-06-15", null), "2026-12-16")).toBe("Expired");
    expect(standing(validity(null, null), "2026-12-16")).toBe("No date");
  });
  it("picks one valid report per item: CPRI or ERDA first, then the most tests", () => {
    const day = "2026-12-17";
    for (const code of new Set(TYPE_TEST_REPORTS.map((t) => t.code))) {
      const best = bestTypeTest(code, day);
      if (!best) continue;
      expect(best.till >= day).toBe(true);
      const same = TYPE_TEST_REPORTS.filter((t) => t.code === code && t.result === "Checked" && !t.remarks.length && validity(t.issued, t.expire).till! >= day);
      if (same.some((t) => firstChoiceLab(t.lab))) expect(firstChoiceLab(best.lab)).toBe(true);
      for (const t of same) if (firstChoiceLab(t.lab) === firstChoiceLab(best.lab)) expect(best.tests.length).toBeGreaterThanOrEqual(t.tests.length);
    }
    expect(bestTypeTest("FA1300004", day)?.certNo).not.toBe("ULR-TC507329000000426F"); // that report is not of this size
    expect(bestTypeTest("FA0100086", "2040-01-01")).toBeNull();
  });
  it("names the tests a requirement asks for", () => {
    expect(testsNamedIn("Type test report incl. hot set test, partial discharge & impulse test")).toEqual(["Hot set test", "Partial discharge test", "Impulse withstand test"]);
    expect(testsNamedIn("Type test report not older than 5 years from CPRI")).toEqual([]);
  });
  it("gives every row the table's columns", async () => {
    for (const t of Object.values(STANDARD_TABLES)) {
      const rows = await t.rows();
      expect(Object.keys(rows[0]).sort()).toEqual(t.columns.map((c) => c.key).sort());
    }
    expect(TYPE_TEST_REPORTS.length).toBe(271);
  });
});
