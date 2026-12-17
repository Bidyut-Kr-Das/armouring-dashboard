import { describe, expect, it } from "vitest";
import { failed, lotChecks, profileOf, type LineIn } from "../../lib/club/insight";
import { coveredConductorOf, kindOf, lotMachine, machineFor, parseArmour, ppExtra, ppMergeHints } from "../../lib/club/polypark";

const ln = (prodOrder: string, stage: string, sfgItem: string, netQty: number, doneQty: number, fgType: string, sfgBom: string | null = null): LineIn => ({ prodOrder, fgType, stage, sfgItem, netQty, doneQty, balance: netQty - doneQty, sfgBom });
const boms = new Map([["S", "STEEL STRIP 4*0.80 MM (IS)"], ["S2", "STEEL STRIP 4*0.60 MM (N)"], ["W", "STEEL WIRE 1.60 MM (N)"], ["AL", "ALUMINIUM STRIP"]]);
/** An armoured cable of `km`, inner sheath done, nothing armoured. */
const pp = (o: string, km: number, more: { bom?: string; mc?: string; fg?: string; ins?: string; cond?: number; inner?: number; size?: number; count?: number | null; grade?: string } = {}) => {
  const fg = more.fg ?? "HT POWER CABLE - ARD";
  const p = profileOf(o, [
    ln(o, "CONDUCTOR", `${more.size ?? 300} SQ. MM. COMPACT CONDUCTOR - ${more.grade ?? "GENERAL"}`, 3 * km, more.cond ?? 3 * km, fg),
    ln(o, "INSULATION", `CORE - ${more.ins ?? "XLPE"}`, 3 * km, 3 * km, fg),
    ln(o, "INNER", "INNER", km, more.inner ?? km, fg),
    ln(o, "ARMOURING", "ARMOUR", km, 0, fg, more.bom ?? "S"),
    ln(o, "FINISH", "FG", km, 0, fg),
  ], boms);
  p.pp = ppExtra(more.mc ?? "L126Y-00001", p, "count" in more ? (more.count ?? null) : 44, `${more.size ?? 300} SQ. MM. COMPACT CONDUCTOR - ${more.grade ?? "GENERAL"}`);
  return p;
};
const fails = (o: ReturnType<typeof pp>, lot: ReturnType<typeof pp>[], running = false) => failed(lotChecks(o, lot, running)).map((c) => c.code);

describe("Poly Park armour from the ERP BOM", () => {
  it("reads kind, metal and size; the grade is not part of the size", () => {
    expect(parseArmour("STEEL STRIP 4*0.60 MM (N)   ")).toEqual({ kind: "strip", aluminium: false, size: "4×0.6" });
    expect(parseArmour("STEEL WIRE 1.60 MM (IS)")).toEqual({ kind: "wire", aluminium: false, size: "1.6" });
    expect(parseArmour("ALUMINIUM STRIP")).toEqual({ kind: "strip", aluminium: true, size: null });
    expect(parseArmour("PVC COMPOUND")).toBeNull();
  });
});

describe("Poly Park lot checks (MD rules 12-Dec-26, section B)", () => {
  const a = pp("A", 10);
  it("B1: lots on armour size and machine only – conductor size, kV, insulation and MC series make no difference", () => {
    expect(fails(pp("B", 10, { size: 185 }), [a])).toEqual([]);
    expect(fails(pp("B", 5, { mc: "SP26Y-00009" }), [a])).toEqual([]);
    expect(fails(pp("B", 5, { ins: "PVC" }), [a])).toEqual([]);
    expect(fails(pp("B", 5, { inner: 0 }), [a])).toEqual([]);
  });
  it("MD 15-Dec-26: HT and LT never in one lot (SFG FG category)", () => {
    expect(fails(pp("B", 5, { fg: "BIG POWER CABLE - ARD" }), [a])).toEqual(["HT / LT"]);
  });
  it("PCR-D-03 (MD 15-Dec-26): General and IS never in one lot, from the conductor name in SFG", () => {
    expect(fails(pp("B", 5, { grade: "IS" }), [a])).toEqual(["PCR-D-03"]);
    expect(fails(pp("B", 5, { grade: "IS" }), [pp("C", 5, { grade: "IS" })])).toEqual([]);
    expect(fails(pp("B", 5, { grade: "TIN" }), [a])).toEqual(["PCR-D-03"]);
    expect(lotChecks(pp("B", 5, { grade: "TIN" }), [a], false).find((c) => c.code === "PCR-D-03")!.order).toBe("General / IS not in conductor name – to confirm");
  });
  it("PCR-L-06 (MD 16-Dec-26, replaces PCR-D-06): same material together, conductor made or not; a lot made earlier with its conductor all made takes no new order", () => {
    expect(fails(pp("B", 5, { cond: 0, size: 185 }), [a])).toEqual([]);
    expect(fails(pp("B", 5, { cond: 0, size: 185 }), [a], true)).toEqual(["PCR-L-06"]);
    expect(fails(pp("B", 5, { cond: 0, size: 185 }), [pp("C", 5, { cond: 3 * 3 })], true)).toEqual([]);
    expect(fails(pp("B", 5, { cond: 0, inner: 0 }), [pp("C", 5, { cond: 3 * 3 })], true)).toEqual(["PCR-J-01"]);
  });
  it("PCR-J-01: a running lot takes no order whose feed is missing; one whose conductor is made is shown, not stopped", () => {
    const c = lotChecks(pp("B", 5, { inner: 0 }), [a], true).find((x) => x.code === "PCR-J-01")!;
    expect(c).toMatchObject({ ok: false, blocking: false, order: "feed coming – can be ready while the lot runs" });
  });
  it("B1: keeps strip sizes apart and strip from wire", () => {
    expect(fails(pp("B", 5, { bom: "S2" }), [a])).toEqual(["B1"]);
    expect(fails(pp("B", 5, { bom: "W" }), [a])).toEqual(["B1"]);
  });
  it("B2: strip lot 30 km, wire lot 20 km, with up to 20 % over allowed", () => {
    expect(fails(pp("B", 26), [a])).toEqual([]); // 36 km = 30 + 20 %
    expect(fails(pp("B", 27), [a])).toEqual(["B2"]);
    expect(fails(pp("B", 14, { bom: "W" }), [pp("C", 10, { bom: "W" })])).toEqual([]); // 24 km = 20 + 20 %
    expect(fails(pp("B", 15, { bom: "W" }), [pp("C", 10, { bom: "W" })])).toEqual(["B2"]);
  });
  it("B9: an order over the limit starts a lot alone, marked to split into lots of about the limit (72 km → 24 km)", () => {
    const big = pp("B", 72);
    expect(fails(big, [])).toEqual([]);
    expect(lotChecks(big, [], false).find((c) => c.code === "B2")!.order).toBe("72 km: split into 3 lots of about 24 km");
  });
  it("B1: one armouring machine per lot; P13 (MD 17-Dec-26): no lot until the count is in the Strip-Wire Count table", () => {
    const no1 = pp("A", 5, { bom: "W", count: 40 });
    expect(fails(pp("B", 5, { bom: "W", count: 30 }), [no1])).toEqual([]);
    expect(fails(pp("B", 5, { bom: "W", count: 60 }), [no1])).toEqual(["B1 machine"]);
    expect(fails(pp("B", 5, { bom: "W", count: null }), [no1])).toEqual(["B1 machine"]);
    expect(lotChecks(pp("B", 5, { bom: "W", count: null }), [no1], false).find((c) => c.code === "B1 machine")!.order).toBe("fill the Strip-Wire Count table (count)");
  });
  it("P13 (MD 17-Dec-26): aluminium armour size from the Strip-Wire Count table – Normal or IS size by the conductor", () => {
    expect(fails(pp("B", 5, { bom: "AL" }), [])).toEqual(["B1"]);
    expect(lotChecks(pp("B", 5, { bom: "AL" }), [], false)[0].order).toContain("fill the Strip-Wire Count table (General size)");
    const withSize = (grade: string) => {
      const o = pp("C", 5, { bom: "AL", grade });
      o.pp = ppExtra("L126Y-00001", o, 44, `300 SQ. MM. COMPACT CONDUCTOR - ${grade}`, { fg: "HT POWER CABLE - ARD", cable: "1 CORE X 300 SQ. MM. AL/ARM (XLPE) - 11 KV", sizes: { "1 CORE X 300 SQ. MM.  AL/ARM (XLPE) - 11 KV": { normal: "2.5", is: "3.15" } } });
      return o;
    };
    expect(withSize("GENERAL").pp!.armour).toEqual({ kind: "strip", aluminium: true, size: "2.5" });
    expect(withSize("IS").pp!.armour!.size).toBe("3.15");
    expect(fails(withSize("GENERAL"), [])).toEqual([]);
  });
});

describe("Poly Park armouring machine", () => {
  const strip = parseArmour("STEEL STRIP 4*0.80 MM")!;
  const wire = (mm: string) => parseArmour(`STEEL WIRE ${mm} MM`)!;
  it("runs on No-1 whatever No-1 can make, on No-4 only the rest", () => {
    expect(machineFor(strip, 48)).toBe("Armouring No-1");
    expect(machineFor(strip, 49)).toBe("Armouring No-4");
    expect(machineFor(wire("2.50"), 20)).toBe("Armouring No-1");
    expect(machineFor(wire("3.15"), 20)).toBe("Armouring No-4");
    expect(machineFor(wire("1.60"), 84)).toBe("Armouring No-4");
    expect(machineFor(wire("4.50"), 20)).toBeNull();
    expect(machineFor(strip, 85)).toBeNull();
  });
  it("places aluminium armour by count", () => {
    const al = parseArmour("ALUMINIUM STRIP")!;
    expect([18, 19, 48, 49].map((n) => machineFor(al, n))).toEqual(["Armouring No-6 (or Multistrand 6)", "Armouring No-1", "Armouring No-1", "Armouring No-4"]);
  });
  it("B1: one machine per lot – No-1 items are never clubbed onto No-4", () => {
    expect(lotMachine(["Armouring No-1", "Armouring No-4"])).toBeNull();
    expect(lotMachine(["Armouring No-1", "Armouring No-1"])).toBe("Armouring No-1");
  });
});

describe("Strip-Wire Count lookup", () => {
  it("matches an item regardless of spacing and case", async () => {
    const { countOf } = await import("../../lib/club/polypark");
    const counts = { "3 CORE X 95 SQ. MM. AL/ARM WIRE (XLPE) - 33 KV": 47 };
    expect(countOf(counts, "3 CORE X 95 SQ. MM. AL/ARM  WIRE (XLPE) - 33 KV")).toBe(47);
    expect(countOf(counts, "3 core x 95 sq. mm. al/arm wire (xlpe) - 33 kv")).toBe(47);
    expect(countOf(counts, "3 CORE X 95 SQ. MM. AL/ARM - STRIP (XLPE) - 33 KV")).toBeNull();
  });
});

describe("Rule 8 (MD 15-Dec-26): lots that can run as one", () => {
  it("pairs lots with the same armour, machine, HT and General / IS, inside the lot limit", () => {
    const h = ppMergeHints([
      { lotNo: "PL-06", members: [pp("A", 15, { grade: "IS" })] },
      { lotNo: "PL-14", members: [pp("B", 6, { grade: "IS" })] },
      { lotNo: "PL-15", members: [pp("C", 6)] },
      { lotNo: "PL-16", members: [pp("D", 32, { grade: "IS" })] },
    ]);
    expect(h.get("PL-06")).toEqual(["PL-14 (21 km together)"]);
    expect(h.get("PL-14")).toEqual(["PL-06 (21 km together)"]);
    expect(h.has("PL-15")).toBe(false);
    expect(h.has("PL-16")).toBe(false);
  });
});

describe("MD rules 16-Dec-26: LT, covered conductor and AB lots (PCR-L-01..05)", () => {
  /** An unarmoured order: conductor, insulation and finish lines, `ins` km of insulation left. */
  const un = (o: string, fg: string, cable: string, cond: string, km: number, more: { condDone?: number; insDone?: number } = {}) => {
    const p = profileOf(o, [
      ln(o, "CONDUCTOR", cond, km, more.condDone ?? km, fg),
      ln(o, "INSULATION", "CORE - XLPE", km, more.insDone ?? 0, fg),
      ln(o, "FINISH", cable, km, 0, fg),
    ], boms);
    p.pp = ppExtra("L126Y-00001", p, null, cond, { fg, cable });
    return p;
  };
  const cov = (o: string, km: number, cond = "AL-59 ACS DOG (6/1/4.72) - 33 KV (IS)", cable = "COVERED CONDUCTOR - AL-59-ACS-DOG (6/1/4.72) - 33 KV", more = {}) => un(o, "COVERED CONDUCTOR", cable, cond, km, more);
  it("kind from the SFG FG category", () => {
    expect([kindOf("HT POWER CABLE - ARD"), kindOf("1 CORE BIG POWER CABLE - ARD"), kindOf("COVERED CONDUCTOR"), kindOf("SMALL ABC"), kindOf("RAILWAY-SIGNALING")]).toEqual(["HT", "LT", "COVERED", "AB", null]);
    expect(coveredConductorOf("AL-59 ACS DOG (6/1/4.72) - 33 KV (GENERAL)")).toBe(coveredConductorOf("AL-59-ACS-DOG (6/1/4.72) - 33 KV (IS)"));
    expect(coveredConductorOf("120 SQ. MM. COVERED CONDUCTOR (GENERAL)")).toBe("120 SQ. MM. COVERED CONDUCTOR");
  });
  it("PCR-L-03: covered conductor – same conductor and kV, General and IS apart, 400 km of insulation left", () => {
    expect(fails(cov("B", 38), [cov("A", 84)])).toEqual([]);
    expect(fails(cov("B", 62, "AL-59 ACS DOG (6/1/4.72) - 33 KV (GENERAL)"), [cov("A", 84)])).toEqual(["PCR-D-03"]);
    expect(fails(cov("B", 9, "AL-59 ACS DOG (6/1/4.72) - 11 KV (IS)", "COVERED CONDUCTOR - AL-59 ACS DOG (6/1/4.72) - 11 KV"), [cov("A", 84)])).toEqual(["kV"]);
    expect(fails(cov("B", 50, "120 SQ. MM. COVERED CONDUCTOR (IS)", "COVERED CONDUCTOR - 1 CORE X 120 SQ. MM. (AAAC) - 33 KV"), [cov("A", 84)])).toEqual(["PCR-L-03/04"]);
    expect(fails(cov("B", 300), [cov("A", 200)])).toEqual(["B2"]); // 500 km > 400 + 20 %
    expect(fails(cov("B", 270), [cov("A", 200)])).toEqual([]); // 470 km inside 480
  });
  it("PCR-L-04: AB cable – same item and kV, small and big apart, 200 km of cable to finish", () => {
    const ab = (o: string, km: number, fg = "BIG ABC", cable = "3 CORE X 70 SQ MM + 1 CORE X 16 SQ MM + 1 CORE X 50 SQ MM (AB CABLES) - 1.1 KV") => un(o, fg, cable, "70 SQ. MM. COMPACT CONDUCTOR - GENERAL", km);
    expect(fails(ab("B", 60), [ab("A", 80)])).toEqual([]);
    expect(fails(ab("B", 200), [ab("A", 80)])).toEqual(["B2"]);
    expect(fails(ab("B", 10, "SMALL ABC"), [ab("A", 80)])).toEqual(["PCR-D-04"]);
    expect(fails(ab("B", 10, "BIG ABC", "3 CORE X 25 SQ MM + 1 CORE X 25 SQ MM (AB CABLES) - 1.1 KV"), [ab("A", 80)])).toEqual(["PCR-L-03/04"]);
  });
  it("PCR-L-01: HT, LT, covered conductor and AB never in one lot", () => {
    expect(fails(cov("B", 10), [pp("A", 10)])).toContain("HT / LT");
  });
  it("PCR-L-06: covered conductor whose conductor is not started joins a new lot of the same conductor", () => {
    expect(fails(cov("B", 10, undefined, undefined, { condDone: 0 }), [cov("A", 84)])).toEqual([]);
  });
  it("PCR-L-02: LT aluminium armour – strip or wire and machine, 200 km; the IS size is no lot condition", () => {
    const lt = (o: string, km: number, bom = "AL") => pp(o, km, { fg: "1 CORE BIG POWER CABLE - ARD", bom, count: 13 });
    const a = lt("A", 123);
    expect(fails(lt("B", 60), [a])).toEqual([]);
    expect(fails(lt("B", 130), [a])).toEqual(["B2"]); // 253 km > 240
    expect(lotChecks(lt("B", 246), [], false).find((c) => c.code === "B2")!.order).toBe("246 km: split into 2 lots of about 123 km");
  });
  it("LT unarmoured: no lot rule given yet – the check says so", () => {
    const p = un("B", "1 CORE BIG POWER CABLE - UNARD", "1 CORE X 185 SQ. MM. AL/UNARD. (XLPE)", "185 SQ. MM. COMPACT CONDUCTOR - GENERAL", 5);
    expect(fails(p, [])).toEqual(["PCR-L"]);
  });
});
