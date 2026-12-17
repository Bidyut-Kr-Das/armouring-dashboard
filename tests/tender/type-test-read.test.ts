// What is kept of the AI's reading of a type test report, and how the two columns show it. Values are made up.
import { expect, it } from "vitest";
import { detailCells } from "../../lib/tables/defs-standard.ts";
import { detailOf, type Reading } from "../../lib/tender/standard/type-test-read.ts";

const read = (o: Partial<Reading> = {}): Reading => ({ test_from: "2022-05-17", test_to: "2022-07-12", test_date_words: "17 May 2022 To 12 July 2022", test_date_page: 1, specials: [], ...o });
const today = "2026-12-17";

it("keeps a date of test only when it is a real past date whose year stands in the report's words", () => {
  expect(detailOf(read(), today)).toMatchObject({ testFrom: "2022-05-17", testTo: "2022-07-12", testDatePage: 1, special: null });
  expect(detailOf(read({ test_from: null }), today)).toMatchObject({ testFrom: "2022-07-12", testTo: "2022-07-12" });
  for (const bad of [{ test_to: "2022-02-30" }, { test_to: "2027-07-12", test_date_words: "12 July 2027" }, { test_date_words: "as per standard" }, { test_from: "2022-08-01" }, { test_to: "July 2022" }, { test_from: null, test_to: null, test_date_words: null }])
    expect(detailOf(read(bad), today)).toMatchObject({ testFrom: null, testTo: null, testDateWords: null, testDatePage: null });
});

it("names each special construction once, in one order, with the report's words", () => {
  const s = (kind: Reading["specials"][number]["kind"], words: string, other: string | null = null) => ({ kind, other, words, page: 3 });
  expect(detailOf(read({ specials: [s("UV resistant", "UV Resistant"), s("FRLS", "FR-LS PVC"), s("FRLS", "A2XFYFRLS"), s("Other", "x"), s("HR-85 (heat resisting)", " ")] }), today))
    .toMatchObject({ special: "FRLS, UV resistant", specialWords: "FR-LS PVC | A2XFYFRLS | UV Resistant", specialPage: 3 });
});

it("the columns say whether the report was not read, says nothing, or gives a test date after its issue", () => {
  const row = { file: "f", testFrom: new Date("2024-02-05"), testTo: new Date("2025-02-26"), testDateWords: "w", testDatePage: 1, specialConstruction: "FRLS", specialWords: "FR-LS PVC", specialPage: 2, model: "m", readAt: new Date() };
  expect(detailCells(row, "2024-02-26")).toEqual({ testDate: "2025-02-26", testDateNote: "Tested 05-02-2024 to 26-02-2025. After the issue date: check the report", special: "FRLS", specialNote: "Page 2: FR-LS PVC" });
  expect(detailCells({ ...row, testFrom: null, testTo: null, specialConstruction: null, specialWords: null, specialPage: null }, null)).toEqual({ testDate: null, testDateNote: "Not stated in the report", special: "None named", specialNote: null });
  expect(detailCells(undefined, null)).toMatchObject({ testDate: null, testDateNote: "Report not read", special: null });
});
