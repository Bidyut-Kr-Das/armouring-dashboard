import { describe, expect, it } from "vitest";
import type { HtItem, HtStage } from "../../lib/dhulagori/ht-rules";
import { abCoresOf, otherRoutes, productOf, strandsInName } from "../../lib/dhulagori/other-routes";

const item = (cable: string, more: Partial<HtItem> = {}): HtItem => ({
  cable, kv: Number(/(\d+)\s*KV/i.exec(cable)?.[1] ?? NaN) || null, sqmm: Number(/(\d+)\s*SQ/i.exec(cable)?.[1] ?? NaN) || null,
  cores: Number(/(\d+)\s*CORE/i.exec(cable)?.[1] ?? NaN) || null, bom: {}, armour: null, armourMaterial: null, count: null, ...more,
});
const all = new Set<HtStage>(["CONDUCTOR", "INSULATION", "LAYING", "INNER", "ARMOURING", "FINISH"]);
const ms = (r: ReturnType<typeof otherRoutes>, s: HtStage) => {
  const x = r.find((y) => y.stage === s)!;
  return x.hold ? `hold ${x.hold.code} [${x.choices.map((c) => c.machine).join(", ")}]` : x.choices.map((c) => `${c.machine} ${c.rate}`).join(", ");
};

describe("Poly Park routing of covered conductor, LT and AB (MD 16-Dec-26)", () => {
  it("product from the SFG FG category", () => {
    expect(productOf("HT POWER CABLE - ARD")).toBe("HT");
    expect(productOf("COVERED CONDUCTOR")).toBe("COVERED");
    expect(productOf("BIG POWER CABLE - ARD")).toBe("LT");
    expect(productOf("SMALL POWER CABLE - UNARD")).toBe("LT");
    expect(productOf("1 CORE BIG POWER CABLE - UNARD")).toBe("LT");
    expect(productOf("SMALL ABC", "3 CORE X 50 + 1 X 35 SQ. MM. AB CABLE - 1.1 KV")).toBe("AB_SMALL");
    expect(productOf("BIG ABC", "3 CORE X 95 SQ. MM. AB CABLE - 11 KV")).toBe("AB_HT");
    expect(productOf("RAILWAY-SIGNALING CABLE -ARD")).toBeNull();
    expect(productOf("CONTROL CABLE -ARD")).toBeNull();
  });
  it("strands from the conductor name", () => {
    expect(strandsInName("AL-59 ACS DOG (6/1/4.72) - 11 KV (GENERAL)")).toBe(7);
    expect(strandsInName("AAAC 7/3.15")).toBe(7);
    expect(strandsInName("61 STRAND CONDUCTOR")).toBe(61);
    expect(strandsInName("120 SQ. MM. COVERED CONDUCTOR (GENERAL)")).toBeNull();
  });
  it("C7 + O: covered conductor – ACS on MST-7; 7-strand alloy on Skip 6 (rate to confirm); Sioplas Line 2; Rewinding 24", () => {
    const acs = otherRoutes("COVERED", item("COVERED CONDUCTOR - AL-59 ACS DOG (6/1/4.72) - 11 KV"), all, "AL-59 ACS DOG (6/1/4.72) - 11 KV (GENERAL)");
    expect(ms(acs, "CONDUCTOR")).toBe("MST-7 15");
    expect(ms(acs, "INSULATION")).toBe("Sioplass Line 2 20");
    expect(ms(acs, "FINISH")).toBe("Rewinding 24 25");
    // O4: curing on Boiler 2
    expect(ms(otherRoutes("COVERED", item("COVERED CONDUCTOR - AL-59 ACS DOG (6/1/4.72) - 11 KV"), new Set<HtStage>(["CURING"]), null), "CURING")).toBe("Boiler 2 20");
    const alloy = otherRoutes("COVERED", item("COVERED CONDUCTOR - 1 CORE X 55 SQ. MM. (AAAC) - 11 KV"), all, "55 SQ. MM. AAAC 7/3.15 (GENERAL)");
    expect(ms(alloy, "CONDUCTOR")).toBe("Skip 6 50");
    const mixed = otherRoutes("COVERED", item("COVERED CONDUCTOR - 1 CORE X 55 SQ. MM. - 11 KV"), all, "55 SQ. MM. AAAC + EC 7/3.15 (GENERAL)");
    expect(ms(mixed, "CONDUCTOR")).toBe("MST-7 15");
    const unknown = otherRoutes("COVERED", item("COVERED CONDUCTOR - 1 CORE X 120 SQ. MM. (AAAC) - 11 KV"), all, "120 SQ. MM. COVERED CONDUCTOR (GENERAL)");
    // P14 (MD 17-Dec-26): strands not in the name from the standard – 120 sq mm = 19 strands → MST-7
    expect(ms(unknown, "CONDUCTOR")).toBe("MST-7 15");
    expect(ms(otherRoutes("COVERED", item("COVERED CONDUCTOR - 11 KV"), all, "COVERED CONDUCTOR (GENERAL)"), "CONDUCTOR")).toBe("hold Q3 []");
  });
  it("M: LT power cable – conductor by strands, insulation by size, HT armouring, outer sheath", () => {
    const small = otherRoutes("LT", item("4 CORE X 35 SQ. MM. AL/ARM - STRIP (XLPE) - 1.1 KV"), all, null);
    expect(ms(small, "CONDUCTOR")).toBe("Skip 6 70, Skip 7 65");
    expect(ms(small, "INSULATION")).toBe("Extruder 24 20");
    // P8 (MD 17-Dec-26): LT multi-core laying and inner sheath by the HT rules
    expect(ms(small, "LAYING")).toBe("DT-3 8, DT-4 7");
    expect(ms(small, "INNER")).toBe("Extruder 60 6, Extruder 59 6, Extruder 36 6");
    // P17 (MD 18-Dec-26): LT outer sheath 8 km/day on its M6 machine
    expect(ms(small, "FINISH")).toBe("Extruder 60 8, Extruder 59 8");
    const mid = otherRoutes("LT", item("3.5 CORE X 95 SQ. MM. AL/ARM - STRIP (XLPE) - 1.1 KV"), all, null);
    expect(ms(mid, "CONDUCTOR")).toBe("Skip (12+7)-3 65, Skip (12+7)-4 65");
    const big = otherRoutes("LT", item("3.5 CORE X 240 SQ. MM. AL/ARM - STRIP (XLPE) - 1.1 KV", { armour: { kind: "strip", aluminium: false, size: "4x0.8" } as HtItem["armour"] }), all, null);
    expect(ms(big, "CONDUCTOR")).toBe("MST-2 15, MST-7 15, MST-1 15, MST-6 15");
    expect(ms(big, "INSULATION")).toBe("Extruder 60 40");
    expect(ms(big, "INNER")).toBe("Extruder 59 6, Extruder 36 6");
    expect(ms(big, "FINISH")).toBe("Extruder 60 8");
    const rc = otherRoutes("LT", item("3.5 CORE X 95 SQ. MM. AL/ARM - STRIP (XLPE) - 1.1 KV", { bom: { FINISH: ["PVC", "RUBBERIZED COTTON TAPE"] } }), all, null);
    expect(ms(rc, "FINISH")).toBe("Extruder 36 8");
    const p400 = otherRoutes("LT", item("1 CORE X 400 SQ. MM. AL/ARM - WIRE (XLPE) - 1.1 KV", { armour: { kind: "wire", aluminium: false, size: "2.5" } as HtItem["armour"] }), all, null);
    expect(ms(p400, "CONDUCTOR")).toBe("MST-1 16");
    expect(ms(p400, "FINISH")).toBe("Extruder 36 8");
  });
  it("N: AB cable – Skip 6 / 7 for 7 strands, insulation lines held for rates, laying / rewinding stage to confirm", () => {
    const ab = otherRoutes("AB_SMALL", item("3 CORE X 50 SQ. MM. AB CABLE - 1.1 KV"), new Set<HtStage>(["CONDUCTOR", "INSULATION", "FINISH"]), "50 SQ. MM. AAAC 7/3.0");
    expect(ms(ab, "CONDUCTOR")).toBe("Skip 6 70, Skip 7 65");
    expect(ms(ab, "INSULATION")).toBe("Extruder 24 20, Extruder 40 25, Extruder 23 25, Extruder 41 25");
    expect(ms(ab, "FINISH")).toBe("Skip 1600 25");
    // P14: AB strands not in the name from the standard – 95 sq mm = 19 strands → Skip (12+7)-3 / -4, then Skip 12 (no rate)
    const ab95 = otherRoutes("AB_SMALL", item("3 CORE X 95 SQ MM + 1 CORE X 16 SQ MM + 1 CORE X 70 SQ MM (AB CABLES)"), new Set<HtStage>(["CONDUCTOR"]), "AB CONDUCTOR (GENERAL)");
    expect(ms(ab95, "CONDUCTOR")).toBe("Skip (12+7)-3 65, Skip (12+7)-4 65, Skip 12 null");
  });
  it("N3: AB laying by cores and size; N4: HT AB taping, DT-3, outer sheath by the HT rules", () => {
    expect(abCoresOf("3 CORE X 70 SQ MM + 1 CORE X 16 SQ MM + 1 CORE X 50 SQ MM (AB CABLES)")).toEqual({ cores: 5, sqmm: 70 });
    const fin = (cable: string) => ms(otherRoutes("AB_SMALL", item(cable), new Set<HtStage>(["FINISH"]), null), "FINISH");
    expect(fin("3 CORE X 70 SQ MM + 1 CORE X 16 SQ MM + 1 CORE X 50 SQ MM (AB CABLES)")).toBe("Skip 1600 25");
    expect(fin("4 CORE X 95 SQ MM + 1 CORE X 16 SQ MM + 1 CORE X 70 SQ MM (AB CABLES)")).toBe("DT-7 36");
    expect(fin("4 CORE X 120 SQ MM + 1 CORE X 16 SQ MM + 1 CORE X 120 SQ MM (AB CABLES)")).toBe("DT-3 15");
    // P11 (MD 17-Dec-26): up to 5 cores above 120 sq mm → DT-3 (15 km/day, P16)
    expect(fin("3 CORE X 150 SQ MM + 1 CORE X 125 SQ MM + 1 CORE X 16 SQ MM (AB CABLES)")).toBe("DT-3 15");
    const ht = otherRoutes("AB_HT", item("3 CORE X 95 SQ. MM. AB CABLE - 11 KV"), new Set<HtStage>(["INSULATION", "LAYING", "FINISH"]), null);
    expect(ms(ht, "LAYING")).toBe("DT-3 15");
    expect(ht.find((r) => r.stage === "FINISH")!.rule).toMatch(/^N4 \/ P12 \(H/);
    // P12: outer sheath before laying in the route list
    expect(ht.map((r) => r.stage).filter((x) => x === "FINISH" || x === "LAYING")).toEqual(["FINISH", "LAYING"]);
  });
});
