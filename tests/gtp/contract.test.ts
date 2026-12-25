// Contract GTP (Puja, 18-Dec-26): benefit proposals are kept only when their clause is on the page and their value comes from it; the
// contract gets a GTP record of its own; Accept / Reject changes the GTP and its client copy. The AI is a fake.
import { describe, expect, it } from "vitest";
import { applyDecisions, checkProposal, NOT_OFFERED, proposeBenefits, valueFromQuote } from "../../lib/gtp/auto/benefits.ts";
import type { GtpItem } from "../../lib/gtp/auto/draft.ts";

const items: GtpItem[] = [{ title: "3.5C x 95 AL XLPE ARM", erpCode: "C1", flags: [], values: [
  { sl: "4", param: "ins_thickness", particulars: "Thickness of insulation", unit: "mm", value: "1.1", status: "OK" },
  { sl: "9", param: "drum_length", particulars: "Standard drum length", unit: "m", value: "1000", status: "OK" },
  { sl: "12", param: "type_test", particulars: "Type test", unit: "", value: "Fire survival test", status: "OK" },
] }];
const pages = { "TS.pdf": ["Clause 5.2 Insulation thickness: nominal 1.1 mm, minimum 0.89 mm at any point.", "Drum length shall be 1000 m ± 5 %. Fire survival test optional, if required by the purchaser."] };

describe("benefit proposals", () => {
  it("takes the new value from the quote, or the quote's number with its own tolerance", () => {
    expect(valueFromQuote("0.89 mm", "minimum 0.89 mm at any point", "Minimum or maximum allowed")).toBe(true);
    expect(valueFromQuote("950 m", "Drum length shall be 1000 m ± 5 %", "Drum length or tolerance")).toBe(true);
    expect(valueFromQuote("900 m", "Drum length shall be 1000 m ± 5 %", "Drum length or tolerance")).toBe(false);
    expect(valueFromQuote(NOT_OFFERED, "Fire survival test optional, if required", "Optional or if required")).toBe(true);
    expect(valueFromQuote(NOT_OFFERED, "Fire survival test shall be done", "Optional or if required")).toBe(false);
  });
  it("drops a proposal whose quote is not on its page, and keeps the row's own value as 'from'", () => {
    const base = { erpCode: "c1", param: "ins_thickness", sl: "4", to: "0.89 mm", kind: "Minimum or maximum allowed" as const, file: "TS.pdf", clause: "5.2", benefit: "less XLPE" };
    expect(checkProposal({ ...base, page: 1, quote: "minimum 0.89 mm at any point" }, pages, items)).toMatchObject({ from: "1.1", to: "0.89 mm", erpCode: "C1", particulars: "Thickness of insulation" });
    expect(checkProposal({ ...base, page: 2, quote: "minimum 0.89 mm at any point" }, pages, items)).toBeNull();
  });
  it("keeps only checked proposals from the AI's answer, one per row", async () => {
    const fake = (async () => ({ proposals: [
      { erp_code: "C1", param: "drum_length", sl: "9", to: "950", kind: "Drum length or tolerance", file: "TS.pdf", page: 2, clause: "", quote: "Drum length shall be 1000 m ± 5 %", benefit: "shorter drums" },
      { erp_code: "C1", param: "drum_length", sl: "9", to: "1050", kind: "Drum length or tolerance", file: "TS.pdf", page: 2, clause: "", quote: "Drum length shall be 1000 m ± 5 %", benefit: "fewer drums" },
      { erp_code: "C1", param: "type_test", sl: "12", to: NOT_OFFERED, kind: "Optional or if required", file: "TS.pdf", page: 2, clause: "", quote: "Fire survival test optional, if required by the purchaser", benefit: "no test cost" },
      { erp_code: "C1", param: "ins_thickness", sl: "4", to: "0.7", kind: "Minimum or maximum allowed", file: "TS.pdf", page: 1, clause: "", quote: "minimum 0.89 mm at any point", benefit: "made up" },
    ] })) as never;
    const r = await proposeBenefits({ items, pages }, { input: 0, output: 0 }, fake);
    expect(r.proposals.map((p) => [p.param, p.to])).toEqual([["drum_length", "950"], ["type_test", NOT_OFFERED]]);
    expect(r.notes[0]).toMatch(/2 suggestions were dropped/);
  });
  it("puts accepted changes in, rejected ones out, and waiting ones in or out by mode", () => {
    const p = [{ id: "a", erpCode: "C1", param: "drum_length", to: "950" }, { id: "b", erpCode: "C1", param: "type_test", to: NOT_OFFERED }] as never;
    const shown = applyDecisions(items, p, { a: { choice: "accept", by: "x", at: "" } }, "proposed")[0].values;
    expect(shown.map((v) => [v.value, v.changed, v.waiting])).toEqual([["1.1", false, false], ["950", true, false], [NOT_OFFERED, true, true]]);
    const sent = applyDecisions(items, p, { a: { choice: "reject", by: "x", at: "" } }, "original")[0].values;
    expect(sent.map((v) => v.value)).toEqual(["1.1", "1000", "Fire survival test"]);
  });
});
