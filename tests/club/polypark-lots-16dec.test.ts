// The draft lots PL-17 to PL-26 of the MD's lot sheet (16-Dec-26), checked with the app's Club & Run rules on SFG
// figures of 16-Dec-26 (conductor / insulation / armouring / finish made and ordered).
import { describe, expect, it } from "vitest";
import { failed, lotChecks, profileOf, type LineIn } from "../../lib/club/insight";
import { ppExtra } from "../../lib/club/polypark";

const boms = new Map([["AL-S", "ALUMINIUM STRIP"], ["AL-W", "ALUMINIUM WIRE ROD"]]);
type St = [stage: string, item: string, net: number, done: number, bom?: string];
const order = (po: string, mc: string, fg: string, cable: string, count: number | null, st: St[]) => {
  const lines: LineIn[] = st.map(([stage, sfgItem, netQty, doneQty, sfgBom]) => ({ prodOrder: po, fgType: fg, stage, sfgItem, netQty, doneQty, balance: netQty - doneQty, sfgBom: sfgBom ?? null }));
  const p = profileOf(po, lines, boms);
  const cond = lines.filter((l) => l.stage === "CONDUCTOR").sort((a, b) => b.netQty - a.netQty)[0];
  p.pp = ppExtra(mc, p, count, cond?.sfgItem ?? null, { fg, cable });
  return p;
};
const LT = "1 CORE BIG POWER CABLE - ARD";
const COV = "COVERED CONDUCTOR";
const DOG33 = "COVERED CONDUCTOR - AL-59-ACS-DOG (6/1/4.72) - 33 KV";
const o1029 = order("P126Y-01029", "L126Y-00381", LT, "1 CORE X 120 SQ. MM. AL/ARD - STRIP (XLPE)", 13, [["CONDUCTOR", "120 SQ. MM. COMPACT CONDUCTOR - GENERAL", 246.27, 115.52], ["INSULATION", "CORE", 246.27, 119.04], ["ARMOURING", "ARM", 246.27, 0, "AL-S"], ["FINISH", "FG", 246.27, 0]]);
const o805 = order("P126Y-00805", "L126Y-00250", LT, "1 CORE X 150 SQ. MM. ALU/ARD (XLPE)", 32, [["CONDUCTOR", "150 SQ. MM. COMPACT CONDUCTOR - GENERAL", 0.69, 0.69], ["INSULATION", "CORE", 0.69, 0.69], ["ARMOURING", "ARM", 0.69, 0, "AL-W"], ["FINISH", "FG", 0.69, 0]]);
const o1030 = order("P126Y-01030", "L126Y-00381", LT, "1 CORE X 95 SQ. MM. AL/ARD - STRIP (XLPE)", 12, [["CONDUCTOR", "95 SQ. MM. COMPACT CONDUCTOR - GENERAL", 180, 0], ["INSULATION", "CORE", 180, 0], ["ARMOURING", "ARM", 180, 0, "AL-S"], ["FINISH", "FG", 180, 0]]);
const cov = (po: string, mc: string, cond: string, cable: string, net: number, cDone: number, iDone: number) => order(po, mc, COV, cable, null, [["CONDUCTOR", cond, net, cDone], ["INSULATION", "COVERING", net, iDone], ["FINISH", cable, net, iDone]]);
const o1049 = cov("P126Y-01049", "L126Y-00387", "AL-59 ACS DOG (6/1/4.72) - 33 KV (GENERAL)", DOG33, 176.45, 134.45, 114.45);
const o971 = cov("P126Y-00971", "SP26Y-00194", "AL-59 ACS DOG (6/1/4.72) - 33 KV (IS)", DOG33, 100, 18, 16);
const o972 = cov("P126Y-00972", "SP26Y-00193", "AL-59 ACS DOG (6/1/4.72) - 33 KV (IS)", DOG33, 50, 18, 12);
const o1094 = cov("P126Y-01094", "L126Y-00359", "120 SQ. MM. COVERED CONDUCTOR (GENERAL)", "COVERED CONDUCTOR - 1 CORE X 120 SQ. MM. (AAAC) - 11 KV", 174, 54, 18);
const o1223 = cov("P126Y-01223", "L126Y-00460", "100 SQ. MM. COVERED CONDUCTOR (TPWODL)", "COVERED CONDUCTOR - 1 CORE x 100 SQ. MM. (AAAC) AL-59 - 11KV", 19, 19, 0);
const o1194 = cov("P126Y-01194", "L126Y-00448", "80 SQ. MM. COVERED CONDUCTOR (TPCODL/GENERAL)", "COVERED CONDUCTOR - 1 CORE X 80 SQ. MM. (AAAC) - 11 KV", 3, 3, 0);
const o1196 = cov("P126Y-01196", "L126Y-00450", "AL-59 ACS DOG (6/1/4.72) - 11 KV (GENERAL)", "COVERED CONDUCTOR - AL-59 ACS DOG (6/1/4.72) - 11 KV", 81, 0, 0);
const AB70 = "3 CORE X 70 SQ MM + 1 CORE X 16 SQ MM + 1 CORE X 50 SQ MM (AB CABLES) (BARE)";
const o1306 = order("P126Y-01306", "SP26Y-00244", "BIG ABC", AB70, null, [["CONDUCTOR", "70 SQ. MM. COMPACT CONDUCTOR - IS", 223.14, 204.35], ["CONDUCTOR", "16 SQ. MM. COMPACT CONDUCTOR - IS", 74.38, 74.38], ["INSULATION", "CORE", 223.14, 108.54], ["FINISH", AB70, 74.38, 11.052]]);
const AB25 = "3 CORE X 25 SQ MM + 1 CORE X 25 SQ MM (AB CABLES) (BARE)";
const o1178 = order("P126Y-01178", "L126Y-00449", "SMALL ABC", AB25, null, [["CONDUCTOR", "25 SQ. MM. COMPACT CONDUCTOR - GENERAL", 30.699, 24], ["INSULATION", "CORE", 92.097, 0], ["FINISH", AB25, 30.699, 0]]);

const fails = (o: ReturnType<typeof order>, lot: ReturnType<typeof order>[]) => failed(lotChecks(o, lot, false)).map((c) => c.code);

describe("Lot sheet PL-17 to PL-26 (16-Dec-26) against the app's rules", () => {
  it("PL-17 / PL-18: 1029 (246.27 km) starts a lot alone and is marked to split in 2 (200 km limit)", () => {
    expect(fails(o1029, [])).toEqual([]);
    expect(lotChecks(o1029, [], false).find((c) => c.code === "B2")!.order).toBe("246.27 km: split into 2 lots of about 123.14 km");
    // 1028: armouring done, only outer sheath left – joins 1029's lot on the cable left to finish.
    const o1028 = order("P126Y-01028", "L126Y-00381", LT, "1 CORE X 120 SQ. MM. AL/ARD - STRIP (XLPE)", 13, [["CONDUCTOR", "120 SQ. MM. COMPACT CONDUCTOR - GENERAL", 180, 180], ["INSULATION", "CORE", 180, 180], ["ARMOURING", "ARM", 180, 180, "AL-S"], ["FINISH", "FG", 180, 155.756]]);
    expect(o1028.pp!.lotKm).toBe(24.24);
    expect(fails(o1028, [o1029])).toEqual(["B2"]); // with the whole of 1029 (246.27 km) it is over 240; with one part (121 km) it fits
  });
  it("PL-19: 805 alone – aluminium wire on Armouring No-1 cannot join the aluminium strip lot of 1029", () => {
    expect(fails(o805, [])).toEqual([]);
    expect(fails(o805, [o1029])).toEqual(expect.arrayContaining(["B1"]));
  });
  it("PL-20 / PL-21: ACS Dog 33 kV – 971 and 972 (IS) together; 1049 (General) apart", () => {
    expect(fails(o972, [o971])).toEqual([]);
    expect(fails(o1049, [o971, o972])).toEqual(["PCR-D-03"]);
  });
  it("PL-22, PL-24: each covered conductor size alone; PL-23 1223 has no General / IS in its SFG name (to confirm)", () => {
    expect(fails(o1094, [])).toEqual([]);
    expect(fails(o1194, [])).toEqual([]);
    expect(fails(o1194, [o1094])).toEqual(["PCR-L-03/04"]);
    expect(fails(o1223, [])).toEqual(["PCR-D-03"]);
  });
  it("PL-25, PL-26: big and small ABC alone", () => {
    expect(fails(o1306, [])).toEqual([]);
    expect(fails(o1178, [])).toEqual([]);
    expect(fails(o1178, [o1306])).toEqual(expect.arrayContaining(["PCR-L-03/04", "PCR-D-04", "PCR-D-03"]));
  });
  it("MD 16-Dec-26 (PCR-L-06): conductor not started still gets a lot (1030 LT, 1196 covered)", () => {
    expect(fails(o1030, [])).toEqual([]);
    expect(fails(o1196, [])).toEqual([]);
  });
});
