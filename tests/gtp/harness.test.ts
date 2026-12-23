import { describe, it, expect } from "vitest";
import { armourCount, copperSc, tapeArea, underNominal, ARMOUR_MIN_COVERAGE } from "../../lib/gtp/harness.ts";

describe("GTP Executive harness (Deepak, 23-Dec-26)", () => {
  it("85% is the company minimum armour coverage", () => expect(ARMOUR_MIN_COVERAGE).toBe(0.85));
  it("ENQ-21909: 4.0 x 0.8 strips over 85.9 mm", () => {
    expect(armourCount({ underDia: 85.9, width: 4, thick: 0.8 }).fullCoverage).toBeCloseTo(68.1, 1);
    expect(armourCount({ underDia: 85.9, width: 4, thick: 0.8, layAngleDeg: 15 }).count).toBe(56);
  });
  it("2C x 6 PVC: 1.4 mm wires over 10.6 mm", () => {
    expect(armourCount({ underDia: 10.6, width: 1.4, coverage: 1 }).count).toBe(26);
    expect(armourCount({ underDia: 10.6, width: 1.4, coverage: 0.9 }).count).toBe(25);
  });
  it("ENQ-21909 screen: 0.03 mm tape, 10% overlap, 80 to 200 C, 3 s", () => {
    const a = tapeArea(39, 0.03);
    expect(a).toBeCloseTo(4.09, 1);
    expect(copperSc({ area: a, seconds: 3, fromC: 80, toC: 200 }).kA).toBeCloseTo(0.30, 1);
  });
  it("XLPE never under nominal", () => { expect(underNominal(7.5, 8.8)).toBe(true); expect(underNominal(8.8, 8.8)).toBe(false); });
});
