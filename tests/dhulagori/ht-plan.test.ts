// Poly Park HT cable rules of the MD, version of 12-Dec-26: machine choice, rule rates, to-confirm points and the plan.
import { describe, expect, it } from "vitest";
import { armouringRoute, conductorClasses, htRoutes, tapingOf, type HtItem, type HtStage } from "../../lib/dhulagori/ht-rules.ts";
import { planHt, projectOf, type HtInput, type HtLine, type HtOrderIn } from "../../lib/dhulagori/ht-plan.ts";
import { parseArmour } from "../../lib/club/polypark.ts";

const ALL = new Set<HtStage>(["CONDUCTOR", "INSULATION", "TAPING", "LAYING", "INNER", "ARMOURING", "FINISH"]);
const item = (cable: string, more: Partial<HtItem> = {}): HtItem => {
  const kv = /(\d+)\s*KV/i.exec(cable);
  const sq = /(\d+)\s*SQ/i.exec(cable);
  const co = /(\d+)\s*CORE/i.exec(cable);
  return {
    cable, kv: kv ? Number(kv[1]) : null, sqmm: sq ? Number(sq[1]) : null, cores: co ? Number(co[1]) : null,
    bom: { TAPING: ["Copper Tape - 50 X 0.060 MM"], LAYING: ["PVC FILLER"], INSULATION: [], CONDUCTOR: ["Aluminium Wire Rod"] },
    armour: parseArmour("STEEL STRIP 4*0.80 MM (IS)"), armourMaterial: "STEEL STRIP 4*0.80 MM (IS)", count: 30, ...more,
  };
};
const routeOf = (it: HtItem, stage: HtStage) => htRoutes(it, ALL).find((r) => r.stage === stage)!;
const ms = (it: HtItem, stage: HtStage) => routeOf(it, stage).choices.map((c) => `${c.machine} ${c.rate ?? "?"}`);
const C = (sq: number, kv = 11, more = "STRIP") => `3 CORE X ${sq} SQ. MM. AL/ARM - ${more} (XLPE) - ${kv} KV`;

describe("A7, C, D: conductor", () => {
  it("A7: up to 150 sq mm 19 wires, 185 to 300 37, 400 and above 61", () => {
    expect([95, 150, 185, 300, 400, 630].map((s) => conductorClasses(s, false).wires)).toEqual([19, 19, 37, 37, 61, 61]);
  });
  it("C1 + D11: 61 strands on MST-1 only, at 12 (not 16)", () => {
    const r = routeOf(item(C(400, 33)), "CONDUCTOR");
    expect(ms(item(C(400, 33)), "CONDUCTOR")).toEqual(["MST-1 12"]);
    expect(r.hold).toBeNull();
  });
  it("C4 + D11: 300 sq mm MST-2 then MST-1; MST-1 37-strand HT at 12", () => {
    expect(ms(item(C(300)), "CONDUCTOR")).toEqual(["MST-2 15", "MST-1 12"]);
  });
  it("C2: 37 strands MST-2, MST-7, MST-1 (12, D11), MST-6", () => {
    expect(ms(item(C(185)), "CONDUCTOR")).toEqual(["MST-2 15", "MST-7 15", "MST-1 12", "MST-6 15"]);
  });
  it("C5 / C6 + D11: 19 strands on Skip (12+7)-3 / -4 at 65; with taping over the conductor MST-2 / MST-7 at 10", () => {
    expect(ms(item(C(120)), "CONDUCTOR")).toEqual(["Skip (12+7)-3 65", "Skip (12+7)-4 65"]);
    const taped = item(C(120), { bom: { CONDUCTOR: ["Aluminium Wire Rod", "NON CONDUCTIVE WATER SWELLABLE TAPE 25 * 0.3 MM"] } });
    expect(ms(taped, "CONDUCTOR")).toEqual(["MST-2 10", "MST-7 10"]);
  });
});

describe("E: HT insulation", () => {
  it("E3 + E4 (MD 14-Dec-26): Poly Park lines only – Sioplas 3 / 4 (KGP) are no choice; Kharagpur core only through the HOD rule", () => {
    expect(ms(item(C(300, 33)), "INSULATION")).toEqual(["CCV Line 6"]);
    expect(ms(item(C(400)), "INSULATION")).toEqual(["CCV Line 8"]);
    expect(ms(item(C(185)), "INSULATION")).toEqual(["Sioplass-01 15"]);
    expect(ms(item(C(240)), "INSULATION")).toEqual(["Sioplass-01 12"]);
    for (const c of [C(150, 33), C(630, 33), C(630)]) expect(routeOf(item(c), "INSULATION")).toMatchObject({ choices: [], hold: { code: "E2" } });
  });  it("E6 (MD 18-Dec-26): the SFG insulation HOD decides the line – Prasenjit Patra → Sioplass-01 (Cyplus 1), Krishna → CCV Line", () => {
    const pp = (cable: string) => ms(item(cable, { insHod: "PRASENJIT PATRA" }), "INSULATION");
    const kk = (cable: string) => ms(item(cable, { insHod: "Krishna Kant Yogendra Yadav" }), "INSULATION");
    // 761 / 762 / 817: 1C × 185 sq mm 33 kV, Poly Park HOD – Sioplass-01 at 8, no E2 hold.
    expect(routeOf(item("1 CORE X 185 SQ. MM. AL/ARM - WIRE (XLPE) - 33 KV", { insHod: "PRASENJIT PATRA" }), "INSULATION")).toMatchObject({ rule: "E6", choices: [{ machine: "Sioplass-01", rate: 8 }], hold: null });
    expect(pp(C(185))).toEqual(["Sioplass-01 15"]);
    expect(pp(C(300))).toEqual(["Sioplass-01 12"]);
    expect(kk(C(400, 33))).toEqual(["CCV Line 6"]);
    expect(kk(C(400))).toEqual(["CCV Line 8"]);
    // The HOD decides the line whatever the size; a size with no rate on that line is held for the rate (Q1).
    expect(routeOf(item(C(300, 33), { insHod: "PRASENJIT PATRA" }), "INSULATION")).toMatchObject({ choices: [{ machine: "Sioplass-01", rate: null }], hold: { code: "Q1" } });
    expect(routeOf(item(C(185), { insHod: "Krishna Kant Yogendra Yadav" }), "INSULATION")).toMatchObject({ choices: [{ machine: "CCV Line", rate: null }], hold: { code: "Q1" } });
    // Another HOD or none: E3 as before.
    expect(ms(item(C(185), { insHod: "LASER PROJECT" }), "INSULATION")).toEqual(["Sioplass-01 15"]);
    expect(routeOf(item(C(185, 33), { insHod: null }), "INSULATION")).toMatchObject({ choices: [], hold: { code: "E2" } });
    expect(routeOf(item(C(185, 33), { insHod: "LASER PROJECT" }), "INSULATION")).toMatchObject({ choices: [], hold: { code: "E2" } });
  });
});

describe("F: HT taping (12-Dec-26)", () => {
  it("F1: variety from the taping BOM", () => {
    expect(tapingOf(["Copper Tape - 50 X 0.060 MM"])).toBe("COPPER");
    expect(tapingOf(["copper tape - 50 x 0.06 mm", "SEMI CONDUCTIVE WATER SWELLABLE TAPE 50 * 0.3 MM"])).toBe("COPPER_WS");
    expect(tapingOf(["Copper Tape - 50 X 0.060 MM", "SEMI CONDUCTING TAPE 50 X 0.12 MM"])).toBe("COPPER_SC");
    expect(tapingOf(["Polyster Tape 50 MM * 0.05", "SEMI CONDUCTIVE WATER SWELLABLE TAPE", "copper tape"])).toBe("THREE");
    expect(tapingOf(["SEMI CONDUCTING TAPE 50 X 0.12 MM"])).toBe("SC_ONLY");
  });
  it("F3: machines and rates by variety and kV", () => {
    const t = (cable: string, tapes: string[]) => ms(item(cable, { bom: { TAPING: tapes } }), "TAPING");
    expect(t(C(185), ["copper tape"])).toEqual(["Taping No-2 12", "Taping No-3 12", "Taping No-1 12"]);
    expect(t(C(185, 33), ["copper tape"])).toEqual(["Taping No-2 12", "Taping No-1 12", "Taping No-3 12"]);
    expect(t(C(185), ["copper tape", "WATER SWELLABLE TAPE"])).toEqual(["Taping No-1 6", "Taping No-3 6"]);
    expect(t(C(185), ["copper tape", "SEMI CONDUCTING TAPE"])).toEqual(["Taping No-1 12", "Taping No-3 12"]);
    expect(t(C(185), ["Polyster Tape", "WATER SWELLABLE TAPE", "copper tape"])).toEqual(["Taping No-1 6"]);
    expect(t(C(185), ["SEMI CONDUCTING TAPE"])).toEqual(["Taping No-2 12", "Taping No-3 12", "Taping No-1 12"]);
  });
  it("L2: 33 kV with water swellable tape at 6", () => expect(ms(item(C(185, 33), { bom: { TAPING: ["copper tape", "WATER SWELLABLE TAPE"] } }), "TAPING")).toEqual(["Taping No-1 6", "Taping No-3 6"]));
  it("F4: Taping No-3 takes 33 kV only up to 185 sq mm; 11 kV any size", () => {
    expect(ms(item(C(300, 33)), "TAPING")).toEqual(["Taping No-2 12", "Taping No-1 12"]);
    expect(ms(item(C(400)), "TAPING")).toEqual(["Taping No-2 12", "Taping No-3 12", "Taping No-1 12"]);
  });
});

describe("G, H: laying and sheathing", () => {
  it("G2 / G3 / G4: PP filler follows the same rule as any item", () => {
    expect(ms(item(C(185)), "LAYING")).toEqual(["DT-3 8", "DT-4 7"]);
    expect(ms(item(C(150, 33), { bom: { LAYING: ["PP FILLER"] } }), "LAYING")).toEqual(["DT-3 8"]);
    expect(ms(item(C(400), { bom: { LAYING: ["PP FILLER"] } }), "LAYING")).toEqual(["DT-4 6"]);
  });
  it("laying for 3 core only", () => expect(htRoutes(item("1 CORE X 630 SQ. MM. AL/ARM (XLPE) - 33 KV"), ALL).some((r) => r.stage === "LAYING")).toBe(false));
  it("H5: inner sheath Extruder 60 up to 185, Extruder 59 above; Extruder 36 last (only with no outer load)", () => {
    expect(ms(item(C(185)), "INNER")).toEqual(["Extruder 60 6", "Extruder 59 6", "Extruder 36 6"]);
    expect(ms(item(C(240)), "INNER")).toEqual(["Extruder 59 6", "Extruder 36 6"]);
  });
  it("H3 (MD 14-Dec-26): Extruder 60 runs only 11 kV up to 300, or 33 kV single core up to 400; Extruder 59 outer only 11 kV up to 300", () => {
    expect(ms(item(C(120, 33)), "INNER")).toEqual(["Extruder 59 6", "Extruder 36 6"]);
    const sc = item("1 CORE X 150 SQ. MM. AL/ARM - STRIP (XLPE) - 33 KV");
    expect(ms(sc, "INNER")[0]).toBe("Extruder 60 6");
    expect(ms(item("1 CORE X 150 SQ. MM. AL/ARM - STRIP (XLPE) - 33 KV"), "FINISH")).toEqual(["Extruder 60 4"]);
  });
  it("H6: 33 kV 3 core, RC tape and TATA Power single core outer go to Extruder 36; up to 185 sq mm there at 4", () => {
    expect(ms(item(C(120, 33)), "FINISH")).toEqual(["Extruder 36 4"]);
    expect(ms(item(C(300, 33)), "FINISH")).toEqual(["Extruder 36 9"]);
    const rc = item(C(95), { bom: { FINISH: ["PVC ST-2 COMPOUND", "RC TAPE 50 MM"] } });
    expect(ms(rc, "FINISH")).toEqual(["Extruder 36 4"]);
    const tata = item("1 CORE X 95 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV", { party: "TATA POWER DELHI DISTRIBUTION LTD" });
    expect(ms(tata, "FINISH")).toEqual(["Extruder 36 4"]);
    expect(ms(tata, "INNER")[0]).toBe("Extruder 60 6");
  });
  it("H8 (MD 15-Dec-26): Laser Haryana (UHBVN RDSS) and Laser NTPC outer sheath always on Extruder 36; other Laser projects as before", () => {
    const L = "LASER POWER & INFRA LTD.";
    expect(ms(item(C(185), { party: L, project: "UHBVN - RDSS - HARYANA" }), "FINISH")).toEqual(["Extruder 36 4"]);
    expect(ms(item(C(185), { party: L, project: "NTPC - RDSS - REASI" }), "FINISH")).toEqual(["Extruder 36 4"]);
    expect(ms(item(C(300), { party: L, project: "NTPC RDSS ED-UDHAMPUR" }), "FINISH")).toEqual(["Extruder 36 9"]);
    expect(ms(item(C(185), { party: L, project: "KESCO - RDSS - KANPUR" }), "FINISH")).toEqual(["Extruder 60 4", "Extruder 59 4"]);
    expect(ms(item(C(185), { party: "OTHER LTD", project: "NTPC" }), "FINISH")).toEqual(["Extruder 60 4", "Extruder 59 4"]);
  });
  it("H4 + H5: STEEL WIRE = GI wire → Extruder 36 at 4, any size; strip above 185 Extruder 36 at 9", () => {
    expect(ms(item(C(185)), "FINISH")).toEqual(["Extruder 60 4", "Extruder 59 4"]);
    expect(ms(item(C(300)), "FINISH")).toEqual(["Extruder 36 9"]);
    const steel = item(C(95, 11, "WIRE"), { armour: parseArmour("STEEL WIRE 4.00 MM (N)"), armourMaterial: "STEEL WIRE 4.00 MM (N)" });
    expect(ms(steel, "FINISH")).toEqual(["Extruder 36 4"]);
    // 1 core 630 sq mm 33 kV aluminium wire: Extruder 60 cannot run it (H3, 33 kV single core up to 400) and P10 gives
    // Extruder 60 only: no machine (Q2).
    const al = item("1 CORE X 630 SQ. MM. AL/ARM (XLPE) - 33 KV", { armour: { kind: "wire", aluminium: true, size: null } });
    expect(routeOf(al, "FINISH").hold?.code).toBe("Q2");
  });
});

describe("B3, B4, I1: armouring machine and rate", () => {
  const strip = parseArmour("STEEL STRIP 4*0.80 MM")!;
  it("machines by armour and count", () => {
    expect(armouringRoute(strip, 48).choices.map((c) => `${c.machine} ${c.rate}`)).toEqual(["Armouring No-1 7"]);
    expect(armouringRoute(parseArmour("STEEL WIRE 3.15 MM"), 40).choices.map((c) => `${c.machine} ${c.rate}`)).toEqual(["Armouring No-4 5"]);
    // I1 (MD 14-Dec-26): Armouring No-6 and Multistrand 6 at 15 km/day, wire and strip.
    expect(armouringRoute({ kind: "wire", aluminium: true, size: "2.5" }, 12).choices.map((c) => `${c.machine} ${c.rate}`)).toEqual(["Armouring No-6 15", "Multistrand 6 15"]);
    expect(armouringRoute({ kind: "strip", aluminium: true, size: "4*0.80" }, 12).choices.map((c) => `${c.machine} ${c.rate}`)).toEqual(["Armouring No-6 15", "Multistrand 6 15"]);
    expect(armouringRoute(strip, null).hold?.code).toBe("Q5");
  });
});

// ── The plan ─────────────────────────────────────────────────────────────────────────────────────────────────────
const line = (stage: HtStage, net: number, done: number, bom: string[], hod: string | null): HtLine => ({ stage, item: stage, net, done, unit: "KM", bom, hod });
/** A 3-core HT cable of `km` with what each stage has done (cable km; core stages ×3). */
function order(no: string, cable: string, km: number, done: Partial<Record<HtStage, number>> = {}, more: { arm?: string[]; hod?: string; cond?: string } = {}): HtOrderIn {
  const c = /1 CORE/.test(cable) ? 1 : 3;
  const l = (s: HtStage, core: boolean, bom: string[]) => line(s, core ? km * c : km, (done[s] ?? 0) * (core ? c : 1), bom, s === "CONDUCTOR" || s === "INSULATION" ? (more.hod ?? null) : null);
  const cond = { ...l("CONDUCTOR", true, ["Aluminium Wire Rod"]), item: more.cond ?? `${/X (\d+)/.exec(cable)![1]} SQ. MM. COMPACT CONDUCTOR - GENERAL` };
  return {
    prodOrder: no, mcNo: "L126Y-1", party: "PARTY", cable, approved: true,
    lines: [
      cond, l("INSULATION", true, ["HT XLPE SIOPLASS (SFG)"]), l("TAPING", true, ["Copper Tape - 50 X 0.060 MM"]),
      ...(c === 3 ? [l("LAYING", false, ["PVC FILLER"])] : []), l("INNER", false, ["RP PVC BLACK 1.45"]), l("ARMOURING", false, more.arm ?? ["STEEL STRIP 4*0.80 MM (IS)"]), l("FINISH", false, ["PVC COMPOUND"]),
    ],
  };
}
const C11 = C(185);
const run = (orders: HtOrderIn[], lots = [{ lotNo: "PL-1", runOrder: 1, approvedByMd: true }], lotOf: (o: HtOrderIn, i: number) => string = () => "PL-1", counts = Object.fromEntries(orders.map((o) => [o.cable!, 30]))) =>
  planHt({ input: { pulledAt: "x", orders } as HtInput, lots, orders: orders.map((o, i) => ({ prodOrder: o.prodOrder, lotNo: lotOf(o, i), runOrderInLot: i })), counts, d0: "2026-12-12", days: 60 });

describe("J: the plan", () => {
  // Small enough that Sioplass-01 is never full.
  const p = run([order("A", C11, 3), order("B", C11, 1.5)]);
  it("plans the full series, conductor to outer sheath (B10)", () => {
    expect(new Set(p.rows.map((r) => r.stage))).toEqual(new Set(["CONDUCTOR", "INSULATION", "TAPING", "LAYING", "INNER", "ARMOURING", "FINISH"]));
    expect(p.orders.every((o) => o.outerEnd)).toBe(true);
    expect(p.held).toEqual([]);
  });
  it("J2: per order and stage, the cumulative plan never passes what the stage before finished by the day before", () => {
    const chain: HtStage[] = ["CONDUCTOR", "INSULATION", "TAPING", "LAYING", "INNER", "ARMOURING", "FINISH"];
    const core = new Set(["CONDUCTOR", "INSULATION", "TAPING"]);
    for (const o of ["A", "B"])
      for (let i = 1; i < chain.length; i++) {
        const cum = (s: HtStage, d: number) => p.rows.filter((r) => r.prodOrder === o && r.stage === s && r.d <= d).reduce((t, r) => t + r.qty / (core.has(s) ? 3 : 1), 0);
        for (let d = 0; d < 60; d++) expect(cum(chain[i], d)).toBeLessThanOrEqual(cum(chain[i - 1], d - 1) + 1e-6);
      }
  });
  it("J1: no machine works more than one day a day; plan = km / rule rate", () => {
    for (const [, rs] of Map.groupBy(p.rows, (r) => `${r.machine}|${r.d}`)) expect(rs.reduce((s, r) => s + r.share, 0)).toBeLessThanOrEqual(1.002);
    for (const r of p.rows.filter((r) => r.rate)) expect(r.share).toBeCloseTo(r.qty / r.rate!, 2);
  });
  it("J1: the second choice only on a day the first is full; E3: never a Kharagpur line, the core waits for Sioplass-01", () => {
    const big = run([order("A", C11, 6), order("B", C11, 4)]);
    expect(big.rows.some((r) => /\(KGP\)/.test(r.machine))).toBe(false);
    for (const [, rs] of Map.groupBy(big.rows.filter((r) => r.stage === "CONDUCTOR"), (r) => r.d)) {
      const ms_ = rs.map((r) => r.machine);
      if (ms_.includes("Skip (12+7)-4")) expect(rs.filter((r) => r.machine === "Skip (12+7)-3").reduce((s, r) => s + r.share, 0)).toBeGreaterThan(0.99);
    }
    expect(big.orders.every((o) => o.outerEnd)).toBe(true);
  });
  it("H4: long inner / outer runs – a change of sheath on an extruder is planned as a ~6 h change", () => {
    const big = run([order("A", C11, 6), order("B", C11, 4), order("C", C11, 5)]);
    for (const [, rs] of Map.groupBy(big.rows.filter((r) => /Extruder/.test(r.machine)), (r) => r.machine)) {
      const jobs = rs.filter((r) => r.prodOrder !== "–");
      const changes = rs.filter((r) => r.labels.includes("Inner ↔ outer sheath change ~6 h (H4)"));
      const switches = jobs.filter((r, i) => i > 0 && r.stage !== jobs[i - 1].stage).length;
      expect(changes.length).toBe(switches);
      for (const c of changes) expect(c.share).toBe(0.25);
    }
  });
  it("B8: the project of a Laser row is the text in brackets of its Party Ref No.", () => {
    expect(projectOf("N926Y-00014 (KESCO - RDSS - KANPUR)")).toBe("KESCO - RDSS - KANPUR");
    expect(projectOf("PO 123")).toBeNull();
  });
  it("A5 (MD 14-Dec-26): only lots approved by the MD; there is no switch to plan others", () => {
    const lots = [{ lotNo: "PL-1", runOrder: 1, approvedByMd: false }];
    expect(run([order("A", C11, 3)], lots).rows).toEqual([]);
  });
  it("A5 (MD 14-Dec-26): no order outside an approved lot is planned – started or not, in no lot or in an unapproved lot", () => {
    const orders = [order("S", C11, 2, { CONDUCTOR: 1 }), order("T", C11, 2, { CONDUCTOR: 1 }), order("L", C11, 2)];
    const q = planHt({
      input: { pulledAt: "x", orders }, lots: [{ lotNo: "PL-5", runOrder: 5, approvedByMd: false }, { lotNo: "PL-1", runOrder: 1, approvedByMd: true }],
      orders: [{ prodOrder: "S", lotNo: "PL-5", runOrderInLot: 1 }, { prodOrder: "L", lotNo: "PL-1", runOrderInLot: 1 }], counts: { [C11]: 30 }, d0: "2026-12-12", days: 60,
    });
    expect(q.orders.map((o) => `${o.prodOrder} ${o.lotNo}`)).toEqual(["L PL-1"]);
    expect(new Set(q.rows.map((r) => r.prodOrder))).toEqual(new Set(["L"]));
  });
  it("A4: an order whose outer sheath is complete is complete – no earlier stage is planned for it", () => {
    const done = order("D", C11, 2, { CONDUCTOR: 2, INSULATION: 1.5, TAPING: 1.5, LAYING: 2, INNER: 2, ARMOURING: 2, FINISH: 2 });
    expect(run([done]).rows).toEqual([]);
  });
  it("lot order: an earlier lot's order gets the machine first", () => {
    const q = run([order("A", C11, 3), order("B", C11, 3)], [{ lotNo: "PL-1", runOrder: 2, approvedByMd: true }, { lotNo: "PL-2", runOrder: 1, approvedByMd: true }], (o) => (o.prodOrder === "A" ? "PL-1" : "PL-2"));
    expect(q.rows.find((r) => r.stage === "CONDUCTOR")!.prodOrder).toBe("B");
  });
  it("I2: armouring keeps its size while cable of it is ready or coming, then changes", () => {
    const ready = { CONDUCTOR: 3, INSULATION: 3, TAPING: 3, LAYING: 3, INNER: 3 };
    const q = run([order("A", C11, 3, ready), order("W", C11, 3, ready, { arm: ["STEEL WIRE 1.60 MM (N)"] }), order("B", C11, 2)]);
    const arm = q.rows.filter((r) => r.stage === "ARMOURING" && r.machine === "Armouring No-1");
    expect(arm.map((r) => r.prodOrder).filter((x, i, a) => x !== a[i - 1])).toEqual(["A", "B", "W"]);
    expect(arm.filter((r) => r.labels.some((l) => l.startsWith("Size change"))).map((r) => r.prodOrder)).toEqual(["W"]);
  });
  it("E3 (MD 14-Dec-26): core made only on Sioplas 4 (KGP), with no Kharagpur HOD, is not planned (E2) and the later stages wait", () => {
    const q = run([order("A", C(150, 33), 2, { CONDUCTOR: 2 })]);
    expect(q.rows.some((r) => /\(KGP\)/.test(r.machine) || r.stage === "INSULATION")).toBe(false);
    expect(q.held.find((h) => h.stage === "INSULATION")).toMatchObject({ code: "E2", left: 6, unit: "core km" });
    expect(q.held.find((h) => h.stage === "TAPING")!.text).toMatch(/^Waits for Insulation/);
  });
  it("E6: a 33 kV 185 sq mm order with Poly Park insulation HOD Prasenjit Patra is planned in full, insulation on Sioplass-01 at 8", () => {
    const q = run([order("G", C(185, 33), 1, {}, { hod: "PRASENJIT PATRA" })]);
    expect(q.held).toEqual([]);
    const ins = q.rows.filter((r) => r.stage === "INSULATION");
    expect(ins.length).toBeGreaterThan(0);
    expect(ins.every((r) => r.machine === "Sioplass-01" && r.rate === 8)).toBe(true);
    expect(ins.reduce((t, r) => t + r.qty, 0)).toBeCloseTo(3, 6);
    expect(q.orders[0].outerEnd).not.toBeNull();
  });
  it("E2 + J4: Kharagpur HOD up to core – conductor and insulation not planned, taping starts on core taken as available", () => {
    const q = run([order("K", C11, 2, {}, { hod: "MUKESH SHARMA" })]);
    expect(q.rows.some((r) => r.stage === "CONDUCTOR" || r.stage === "INSULATION")).toBe(false);
    expect(q.rows.find((r) => r.stage === "TAPING")!).toMatchObject({ d: 0, feed: "Core · Kharagpur (E2)" });
    expect(q.orders[0].core).toBe("Kharagpur (HOD MUKESH SHARMA)");
    expect(q.orders[0].outerEnd).not.toBeNull();
  });
  it("Kharagpur core by transfer challan: taping takes what is at Poly Park on day 1, the rest from day 2", () => {
    const o = order("K", C11, 2, { CONDUCTOR: 2, INSULATION: 2 }, { hod: "MUKESH SHARMA" });
    const item = o.lines.find((l) => l.stage === "INSULATION")!.item;
    const q = planHt({
      input: { pulledAt: "x", orders: [o] }, lots: [{ lotNo: "PL-1", runOrder: 1, approvedByMd: true }], orders: [{ prodOrder: "K", lotNo: "PL-1", runOrderInLot: 1 }],
      counts: { [C11]: 30 }, d0: "2026-12-12", days: 60, transfers: { [item]: { km: 1.5, rows: 1, last: { voucher: "L126D11-007", date: "2026-12-11" } } },
    });
    const tap = q.rows.filter((r) => r.stage === "TAPING");
    expect(tap[0]).toMatchObject({ d: 0, qty: 1.5, feed: "Core · Kharagpur · challan L126D11-007 (2026-12-11)" });
    expect(tap[1]).toMatchObject({ d: 1, feed: "Core · Kharagpur · not at Poly Park yet (curing, truck load to confirm)" });
    expect(q.orders[0].core).toBe("Kharagpur (HOD MUKESH SHARMA) · at Poly Park by challan: 1.5 core km");
  });
  it("B9 (MD, 15-Dec-26): an order split over lots is planned part by part, each in its own lot with its share", () => {
    const o = order("S", C11, 6, { CONDUCTOR: 6, INSULATION: 6, TAPING: 6, LAYING: 6, INNER: 6, ARMOURING: 1 });
    const lots = [{ lotNo: "PL-7", runOrder: 7, approvedByMd: true }, { lotNo: "PL-8", runOrder: 8, approvedByMd: true }, { lotNo: "PL-9", runOrder: 9, approvedByMd: false }];
    const q = planHt({
      input: { pulledAt: "x", orders: [o] }, lots,
      orders: [{ prodOrder: "S", lotNo: "PL-7", runOrderInLot: 1, part: 1, partKm: 2 }, { prodOrder: "S", lotNo: "PL-8", runOrderInLot: 1, part: 2, partKm: 2 }, { prodOrder: "S", lotNo: "PL-9", runOrderInLot: 1, part: 3, partKm: 1 }],
      counts: { [C11]: 30 }, d0: "2026-12-12", days: 60,
    });
    const arm = (po: string) => q.rows.filter((r) => r.prodOrder === po && r.stage === "ARMOURING").reduce((t, r) => t + r.qty, 0);
    // 6 km shared 2 : 2 : 1 (2.4 / 2.4 / 1.2); the 1 km done fills part 1 first. Part 3's lot is not approved: not planned.
    expect(arm("S (part 1)")).toBeCloseTo(1.4, 3);
    expect(arm("S (part 2)")).toBeCloseTo(2.4, 3);
    expect(arm("S (part 3)")).toBe(0);
    expect(new Set(q.rows.filter((r) => r.prodOrder.startsWith("S")).map((r) => `${r.prodOrder} ${r.lotNo}`))).toEqual(new Set(["S (part 1) PL-7", "S (part 2) PL-8"]));
  });
  it("E5: a long-run line finishes the ready core of its run group, then changes with half a day", () => {
    const gen = "185 SQ. MM. COMPACT CONDUCTOR - GENERAL";
    const is = "185 SQ. MM. COMPACT CONDUCTOR - IS";
    const q = run([order("G1", C11, 1, { CONDUCTOR: 1 }, { cond: gen }), order("I1", C11, 1, { CONDUCTOR: 1 }, { cond: is }), order("G2", C11, 1, { CONDUCTOR: 1 }, { cond: gen })]);
    const ins = q.rows.filter((r) => r.machine === "Sioplass-01");
    // G1 and G2 (same group) before I1, though I1 comes before G2 in lot order; then one change of ½ day.
    expect(ins.filter((r) => r.prodOrder !== "–").map((r) => r.prodOrder).filter((x, i, a) => x !== a[i - 1])).toEqual(["G1", "G2", "I1"]);
    const change = ins.filter((r) => r.labels.some((l) => l.startsWith("Run change")));
    expect(change.map((r) => r.share)).toEqual([0.5]);
    expect(change[0].labels[0]).toBe("Run change ½ day (E5e)");
  });
  it("P2 (MD 17-Dec-26, K3): after a run, a ready similar item (same kV, conductor size and type) goes first, then lot order", () => {
    const gen = "185 SQ. MM. COMPACT CONDUCTOR - GENERAL";
    const is = "185 SQ. MM. COMPACT CONDUCTOR - IS";
    const taped = order("Y", C11, 1, { CONDUCTOR: 1 }, { cond: gen });
    taped.lines.find((l) => l.stage === "CONDUCTOR")!.bom = ["Aluminium Wire Rod", "SEMI CONDUCTING TAPE"];
    const q = run([order("G1", C11, 1, { CONDUCTOR: 1 }, { cond: gen }), order("X", C11, 1, { CONDUCTOR: 1 }, { cond: is }), taped]);
    const ins = q.rows.filter((r) => r.machine === "Sioplass-01" && r.prodOrder !== "–");
    expect(ins.map((r) => r.prodOrder).filter((x, i, a) => x !== a[i - 1])).toEqual(["G1", "Y", "X"]);
  });
  it("no curing day before taping (MD 14-Dec-26): Sioplass-01 core goes to taping the next day (J2)", () => {
    const q = run([order("A", C11, 1, { CONDUCTOR: 1 })]);
    const ins = q.rows.find((r) => r.stage === "INSULATION")!;
    const tap = q.rows.find((r) => r.stage === "TAPING")!;
    expect(ins).toMatchObject({ machine: "Sioplass-01", d: 0, labels: [] });
    expect(tap).toMatchObject({ d: 1, feed: "Insulation · Sioplass-01 · 2026-12-12" });
  });
  it("J5: every line says where its input comes from", () => {
    expect(p.rows.every((r) => r.feed.length > 1)).toBe(true);
    expect(p.rows.find((r) => r.stage === "CONDUCTOR")!.feed).toBe("Aluminium rod · store");
    expect(p.rows.find((r) => r.stage === "INSULATION")!.feed).toBe("Conductor · MST-2 · 2026-12-12");
  });
  it("a stage on hold is not planned, and what waits on it says so", () => {
    const o = order("A", C11, 2, { CONDUCTOR: 2, INSULATION: 2 });
    o.lines.find((l) => l.stage === "TAPING")!.bom = ["Polyster Tape 50 MM * 0.05"];
    const q = run([o]);
    expect(q.rows.some((r) => r.stage === "TAPING")).toBe(false);
    expect(q.held.find((h) => h.stage === "TAPING")!.code).toBe("Q3");
    expect(q.held.find((h) => h.stage === "FINISH")!.text).toMatch(/^Waits for Taping/);
  });
  it("D11: 400 sq mm conductor is planned on MST-1 at 12", () => {
    const q = run([order("A", C(400, 33), 2)]);
    expect(q.rows.find((r) => r.stage === "CONDUCTOR")).toMatchObject({ machine: "MST-1", rate: 12 });
  });
  it("P13 (MD 17-Dec-26): aluminium armour size from the Strip-Wire Count table; not there = fill the table", () => {
    const al = (cond?: string) => order("A", "1 CORE X 630 SQ. MM. AL/ARM (XLPE) - 33 KV", 2, { CONDUCTOR: 2, INSULATION: 2, TAPING: 2, INNER: 2 }, { arm: ["Aluminium Wire Rod"], cond });
    const q = run([al()]);
    expect(q.held.find((h) => h.stage === "ARMOURING")!.code).toBe("B6");
    expect(q.held.find((h) => h.stage === "ARMOURING")!.text).toContain("Fill the Strip-Wire Count table");
    expect(q.held.find((h) => h.stage === "ARMOURING")!.text).toContain("Normal size needed");
    const sizes = { "1 CORE X 630 SQ. MM. AL/ARM (XLPE) - 33 KV": { normal: "2.5", is: "3.15" } };
    const ok = planHt({ input: { pulledAt: "x", orders: [al()] } as HtInput, lots: [{ lotNo: "PL-1", runOrder: 1, approvedByMd: true }], orders: [{ prodOrder: "A", lotNo: "PL-1", runOrderInLot: 0 }], counts: { "1 CORE X 630 SQ. MM. AL/ARM (XLPE) - 33 KV": 30 }, sizes, d0: "2026-12-12", days: 60 });
    expect(ok.orders[0].armour).toBe("aluminium wire 2.5");
    expect(ok.rows.some((r) => r.stage === "ARMOURING")).toBe(true);
    const noGrade = run([al("630 SQ. MM. COMPACT CONDUCTOR")]);
    expect(noGrade.held.find((h) => h.stage === "ARMOURING")!.code).toBe("Q3");
  });
  it("P10 (MD 17-Dec-26): single core above 185 sq mm with aluminium wire armour – outer sheath on Extruder 60 at 10", () => {
    const al = item("1 CORE X 400 SQ. MM. AL/ARM (XLPE) - 33 KV", { armour: { kind: "wire", aluminium: true, size: null } });
    expect(ms(al, "FINISH")).toEqual(["Extruder 60 10"]);
    const laser = item("1 CORE X 300 SQ. MM. AL/ARM (XLPE) - 11 KV", { armour: { kind: "wire", aluminium: true, size: null }, party: "LASER POWER & INFRA LTD.", project: "NTPC RDSS" });
    expect(ms(laser, "FINISH")[0]).toMatch(/^Extruder 36/);
  });
  it("B5: no wire / strip count = armouring not planned", () => {
    const q = run([order("A", C11, 2)], undefined, undefined, {});
    expect(q.held.find((h) => h.stage === "ARMOURING")!.code).toBe("Q5");
  });
});
