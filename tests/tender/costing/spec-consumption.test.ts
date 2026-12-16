import { describe, expect, it } from "vitest";
import { assessLayers, rateName } from "../../../lib/tender/costing/spec-consumption.ts";

const sv = (o: Record<string, string>) => new Map(Object.entries(o).map(([k, v]) => [k, { value: v, source: `TENDER - Spec p.1 (${k})` }]));

describe("consumption assessed from the specification (Puja, 16-Dec-26)", () => {
  it("LT armoured: every layer from the spec's thicknesses by geometry, each with its formula and source", () => {
    const a = assessLayers("4 CORE X 16 SQ. MM. AL/ARD - STRIP (PVC)", sv({ ins_thk: "1.0", inner_sheath_thk: "0.3", armour_size: "4 x 0.8 strip", outer_sheath_thk: "1.4" }));
    expect(a.missing).toEqual([]);
    expect(a.layers.map((l) => l.role)).toEqual(["conductor", "insulation", "inner sheath", "armour", "outer sheath"]);
    const cond = a.layers[0];
    expect(cond.kg).toBeCloseTo(4 * 16 * 2.703 * 1.02, 1);
    expect(a.layers.every((l) => l.formula && (l.role === "conductor" || l.source.startsWith("TENDER")))).toBe(true);
    expect(a.od).toBeGreaterThan(20);
  });
  it("a missing thickness is named, never guessed", () => {
    const a = assessLayers("4 CORE X 16 SQ. MM. AL/ARD - STRIP (PVC)", sv({ ins_thk: "1.0" }));
    expect(a.missing).toEqual(expect.arrayContaining(["inner sheath thickness", "armour strip thickness", "outer sheath thickness"]));
    expect(a.od).toBeNull();
  });
  it("LT XLPE without spec thicknesses: IS 7098-1 tables give insulation, inner sheath, armour and outer sheath (Puja, 16-Dec-26)", () => {
    const a = assessLayers("3.5 CORE X 300 SQ. MM. AL/ARD - STRIP (XLPE)", new Map());
    expect(a.missing).toEqual([]);
    const n = a.notes.join("\n");
    expect(n).toMatch(/insulation thickness: 1.8 \(IS 7098-1 Table 3, 300 sq mm/);
    expect(n).toMatch(/reduced neutral 150 sq mm \(IS 7098-1 Table 2/);
    expect(n).toMatch(/IS 7098-1 Table 6/);
    expect(n).toMatch(/IS 7098-1 Table 8/);
    expect(a.layers.map((l) => l.role)).toEqual(["conductor", "insulation", "inner sheath", "armour", "outer sheath"]);
  });
  it("names what else the spec asks for that is not weighed", () => {
    const a = assessLayers("4 CORE X 16 SQ. MM. AL/ARD - STRIP (XLPE)", sv({ filler: "PVC filler with water swellable tape" }));
    expect(a.notes.join("\n")).toMatch(/water blocking tape \/ yarn: not weighed/);
  });
  it("maps layers to DAILY RM RATES names, the item's own price-list materials first", () => {
    const names = ["Alumimium", "Alumimium Alloy", "LT-XLPE", "HT-XLPE", "PVC Type ST-2", "Galvanised Steel Flat Strip", "Copper Tape - 0.04 mm"];
    expect(rateName({ role: "conductor", material: "aluminium", kg: 1, formula: "", source: "" }, names, [])).toBe("Alumimium");
    expect(rateName({ role: "outer sheath", material: "PVC outer sheath", kg: 1, formula: "", source: "" }, names, [])).toBe("PVC Type ST-2");
    expect(rateName({ role: "armour", material: "galvanised steel flat strip 4 x 0.8", kg: 1, formula: "", source: "" }, names, [])).toBe("Galvanised Steel Flat Strip");
    expect(rateName({ role: "metallic screen", material: "copper tape 0.04 mm", kg: 1, formula: "", source: "" }, names, [])).toBe("Copper Tape - 0.04 mm");
  });
});
