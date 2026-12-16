// Laser's standard CSDs by ERP item code and its type test reports, from Samrat's sheet "CSD UPLOADING/TYPE TEST ATTACHMENT" (16-Dec-26).
// Every PDF was opened and read once (docs/standard-csd-and-type-tests.md); a new upload is not here until that is done again. Server side only.
import csdJson from "./csd.json" with { type: "json" };
import testsJson from "./type-tests.json" with { type: "json" };
import namesJson from "./test-names.json" with { type: "json" };

export const CSD_RESULTS = ["Matches", "Does not match", "Code not in item master", "File does not open"] as const;
export type StandardCsd = { code: string; name: string; type: string; result: (typeof CSD_RESULTS)[number]; mismatch: string; titleBlock: string; uploaded: string; url: string };
export const STANDARD_CSDS: StandardCsd[] = (csdJson as string[][]).map(([code, name, type, result, mismatch, titleBlock, uploaded, url]) => ({ code, name, type, result: result as StandardCsd["result"], mismatch, titleBlock, uploaded, url }));
const byCode = new Map(STANDARD_CSDS.map((c) => [c.code, c]));
/** The standard CSD of an item code, only when its drawing was checked to be of that item. */
export const standardCsd = (code: string | null | undefined): StandardCsd | null => {
  const c = byCode.get((code ?? "").trim().toUpperCase());
  return c && c.result === "Matches" ? c : null;
};

export type TypeTestReport = { id: number; lab: string; certNo: string | null; issued: string | null; expire: string | null; code: string; name: string; type: string;
  /** The tests read in the report, each with the first page that names it. */ tests: { name: string; page: number }[]; standards: string[]; result: string; remarks: string[]; pages: number; url: string };
type RawTest = [number, string, string | null, string, string, string, string, string, [string, number][], string[], string, string[], number, string];
export const TYPE_TEST_REPORTS: TypeTestReport[] = (testsJson as unknown as RawTest[]).map(([id, lab, certNo, issued, expire, code, name, type, tests, standards, result, remarks, pages, url]) =>
  ({ id, lab, certNo, issued: issued || null, expire: expire || null, code, name, type, tests: tests.map(([n, page]) => ({ name: n, page })), standards, result, remarks, pages, url }));

const TEST_NAMES = (namesJson as [string, string][]).map(([name, re]) => ({ name, re: new RegExp(re, "i") }));
/** The type tests a tender's requirement names. */
export const testsNamedIn = (text: string) => TEST_NAMES.filter((t) => t.re.test(text)).map((t) => t.name);
