// Standard CSD and type test report masters (user, 16-Dec-26): shown on the Masters desk and under 1 Enquiry. Read from lib/tender/standard.
import type { ColumnDef, RowsTableDef } from "./defs.ts";

const text = (key: string, label: string, o: Partial<ColumnDef> = {}): ColumnDef => ({ key, label, kind: "text", ...o });
const day = (key: string, label: string): ColumnDef => ({ key, label, kind: "day" });

export const STANDARD_TABLES = {
  "standard-csd": {
    name: "standard-csd",
    title: "Standard CSD",
    roles: [],
    defaultSize: 25,
    defaultSort: { key: "code", dir: "asc" },
    columns: [
      text("code", "Item code", { copy: true }), text("name", "Item name", { wrap: true }), text("type", "Item type"), text("file", "CSD", { link: true }),
      text("result", "Check", { tones: { Matches: "good", "Does not match": "critical", "Code not in item master": "warning", "File does not open": "critical" } }),
      text("mismatch", "What does not match", { wrap: true }), text("titleBlock", "Title block to correct", { wrap: true }), day("uploaded", "Uploaded"),
    ],
    rows: async () => {
      const { STANDARD_CSDS } = await import("../tender/standard/index.ts");
      return STANDARD_CSDS.map((c) => ({ code: c.code, name: c.name, type: c.type || null, file: c.result === "File does not open" ? null : c.url, result: c.result, mismatch: c.mismatch || null, titleBlock: c.titleBlock || null, uploaded: c.uploaded || null }));
    },
  },
  "type-test-reports": {
    name: "type-test-reports",
    title: "Type test reports",
    roles: [],
    defaultSize: 25,
    defaultSort: { key: "issued", dir: "desc" },
    columns: [
      text("certNo", "Report no.", { copy: true }), text("lab", "Laboratory"), text("code", "Item code", { copy: true }), text("name", "Item name", { wrap: true }), text("type", "Item type"),
      text("file", "Report", { link: true }), text("tests", "Tests included (first page)", { wrap: true, width: 420 }), { key: "testCount", label: "Tests", kind: "number", format: "int" }, text("standards", "Standards", { wrap: true }),
      text("standing", "Validity today", { tones: { Valid: "good", "Valid only with Covid letter": "warning", Expired: "critical", "No date": "neutral" } }),
      day("issued", "Issued"), day("till", "Valid till (5 years)"), day("covidTill", "Valid till with Covid letter"), text("letter", "Covid letter", { link: true }),
      text("result", "Check", { tones: { Checked: "good", "File does not open": "critical", "Not readable": "warning", "No file": "critical" } }), text("remarks", "To check", { wrap: true }),
    ],
    rows: async () => {
      const [{ TYPE_TEST_REPORTS }, { COVID_LETTER, standing, validity }, { todayIst }] = await Promise.all([import("../tender/standard/index.ts"), import("../tender/standard/type-test-validity.ts"), import("../tender/logistics-data.ts")]);
      const today = todayIst();
      return TYPE_TEST_REPORTS.map((t) => {
        const v = validity(t.issued, t.expire);
        return {
          certNo: t.certNo, lab: t.lab, code: t.code, name: t.name, type: t.type || null, file: t.result === "File does not open" ? null : t.url,
          tests: t.tests.map((x) => `${x.name} (${x.page})`).join(", ") || null, testCount: t.tests.length || null, standards: t.standards.join(", ") || null,
          standing: standing(v, today), issued: t.issued, till: v.till, covidTill: v.covidTill, letter: v.covidTill ? COVID_LETTER.url : null, result: t.result, remarks: t.remarks.join("; ") || null,
        };
      });
    },
  },
} satisfies Record<string, RowsTableDef>;
