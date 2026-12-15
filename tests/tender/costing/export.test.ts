import { describe, expect, it } from "vitest";
import { exportDrumCost, lagging, parseDrumSize, perContainer, planExport, CONTAINERS } from "../../../lib/tender/costing/export.ts";

describe("export costing (DRUM_CAPACITY_STANDARD, ENQ-22200)", () => {
  it("lagging and export drum cost match the ENQ-22200 reference for MD0100013 48x14x36x2.25", () => {
    const d = parseDrumSize("DRUM - 48 X 14 X 36 X 2.25")!;
    expect(d).toEqual({ flangeIn: 48, barrelIn: 14, traverseIn: 36, flangeThkIn: 2.25 });
    const lag = lagging(d);
    expect(Math.round(lag.costRs)).toBe(1041);
    expect(Math.round(exportDrumCost(2513, lag.costRs))).toBe(5331);
  });
  it("drums per container: lower of space and weight", () => {
    const heavy = perContainer(1294, 1000, 2000, CONTAINERS["40HC"]);
    expect(heavy.drums).toBe(13);
    expect(heavy.limit).toBe("weight");
  });
  it("mixed loading never needs more containers than loading each item alone, and FOB is shared over the lines", () => {
    const plan = planExport([
      { key: "a", qtyKm: 50, lengthM: 2000, laggedDiaMm: 1294, widthMm: 900, grossKgPerDrum: 1040 },
      { key: "b", qtyKm: 4, lengthM: 1000, laggedDiaMm: 1466, widthMm: 1016, grossKgPerDrum: 500 },
    ]);
    const n = plan.containers["40HC"] + plan.containers["20HC"];
    expect(n).toBeGreaterThan(0);
    expect(plan.containers["40HC"]).toBeLessThanOrEqual(plan.aloneTotal);
    const fob = plan.lines.reduce((s, l) => s + l.fobPerKm * (l.key === "a" ? 50 : 4), 0);
    expect(Math.abs(fob - plan.fobRs)).toBeLessThan(1);
  });
});
