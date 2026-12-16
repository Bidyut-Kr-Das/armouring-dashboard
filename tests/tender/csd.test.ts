import { describe, expect, it } from "vitest";
import { csdSpec, csdSvg } from "../../lib/tender/csd.ts";

describe("built-in CSD (Puja, 15-Dec-26)", () => {
  it("HT XLPE: insulation, inner sheath, armour and outer sheath from IS 7098-2; conductor dia calculated; typed values win", () => {
    const s = csdSpec("3 CORE X 300 SQ. MM. AL/ARD - STRIP (XLPE) - 11 KV", { kv: "6.35/11 kV", condScreen: "0.5", insScreen: "0.5" });
    expect(s.insThk).toMatchObject({ value: "3.6", source: "IS" });
    expect(s.conductorDia.source).toBe("CALC");
    expect(s.innerThk.source).toBe("IS");
    expect(s.armour.source).toBe("IS");
    expect(s.outerThk.source).toBe("IS");
    const d = csdSvg(s, { docket: "ENQ-1", item: "x", date: "2026-12-15" });
    expect(d.complete).toBe(true);
    expect(d.svg).toContain("<svg");
    expect(d.svg).toContain("Insulation: XLPE, 3.6 mm");
    const p = csdSvg(s, { docket: "ENQ-1", item: "x", date: "2026-12-15" }, "pictorial");
    expect(p.svg).toContain("Insulation: XLPE<");
    expect(p.svg).not.toMatch(/3\.6 mm/);
    expect(p.svg).toContain("Voltage grade: 6.35/11 kV");
  });
  it("LT: no thickness is guessed; the drawing says what to fill", () => {
    const s = csdSpec("4 CORE X 16 SQ. MM. AL/ARD - STRIP (PVC)", {});
    expect(s.insThk.source).toBe("BLANK");
    const d = csdSvg(s, { docket: "ENQ-1", item: "x", date: "2026-12-15" });
    expect(d.complete).toBe(false);
    expect(d.missing).toContain("Insulation thickness (mm)");
    expect(d.svg).toContain("INCOMPLETE");
  });
});
