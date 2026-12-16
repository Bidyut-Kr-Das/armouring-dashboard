import { describe, expect, it } from "vitest";
import { CSD_RESULTS, STANDARD_CSDS, standardCsd, testsNamedIn, TYPE_TEST_REPORTS } from "../../lib/tender/standard/index.ts";
import { standing, validity } from "../../lib/tender/standard/type-test-validity.ts";
import { STANDARD_TABLES } from "../../lib/tables/defs-standard.ts";

describe("standard CSDs", () => {
  it("has one drawing per item code, and says what is wrong where it does not match", () => {
    expect(new Set(STANDARD_CSDS.map((c) => c.code)).size).toBe(STANDARD_CSDS.length);
    for (const c of STANDARD_CSDS) {
      expect(CSD_RESULTS).toContain(c.result);
      expect(c.result === "Does not match").toBe(c.mismatch !== "");
      expect(c.url).toMatch(/^https:\/\/\S+$/);
    }
  });
  it("offers a line only a drawing that is of its item", () => {
    expect(standardCsd(" fa1300243 ")?.code).toBe("FA1300243");
    expect(standardCsd("FA0900201")).toBeNull(); // its title block is FA0900206
    expect(standardCsd(null)).toBeNull();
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
