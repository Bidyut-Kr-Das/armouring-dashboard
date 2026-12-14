import { describe, expect, it } from "vitest";
import { cleanMachines, isPvaHead, pvaMachinesFor } from "../../lib/cards/parts/access.ts";
import { codeOf, compareDay, hasMachine, lockAt, machineDays, planLines, PVA_DEFAULTS, pvaRules, reasonSummary, trend, type Reason } from "../../lib/cards/pva/logic.ts";
import { renderPva } from "../../lib/cards/pva/render.ts";
import type { PlanRow } from "../../lib/cards/sheet.ts";

const job = (o: Partial<PlanRow>): PlanRow => ({ version: "", rowNo: 1, day: "2026-12-14", process: "Insulation", machine: "Extruder 22", prodOrder: "P726Y-00100", mc: "", partyCable: "ABC · 4C x 35", lot: "", qty: 5, unit: "km", sizeCore: "", material: "", feed: "", feedStatus: "ok", job: "", ...o }) as PlanRow;
const sec = () => "Insulation & Sheath";
const why = (o: Partial<Reason>): Reason => ({ day: "2026-12-14", shift: "D", machine: "Extruder 22", prodOrder: "P726Y-00100", stage: "Insulation", reason: "Power cut", remark: "", enteredBy: "s@x.com", enteredAt: new Date("2026-12-14T10:00:00Z"), ...o });

describe("Plan vs Actual codes (logic file 3)", () => {
  it("gives the fixed codes, and leaves Met / Short blank until the Met limit is set", () => {
    expect(codeOf(10, null, 95)).toBe("");
    expect(codeOf(10, 0, 95)).toBe("Not run");
    expect(codeOf(0, 2, 95)).toBe("Not in plan");
    expect(codeOf(10, 12, 95)).toBe("Extra");
    expect(codeOf(10, 9.6, 95)).toBe("Met");
    expect(codeOf(10, 9, 95)).toBe("Short");
    expect(codeOf(10, 9, null)).toBe("");
    expect(codeOf(10, 10, null)).toBe("Met");
  });
  it("keeps the MD's open values blank and lets a rules version set them", () => {
    expect(PVA_DEFAULTS.metLimitPct).toBeNull();
    expect(PVA_DEFAULTS.entryLimitH).toBeNull();
    expect(PVA_DEFAULTS.reasons).toHaveLength(10);
    expect(pvaRules({ pva: { metLimitPct: 95 } }).metLimitPct).toBe(95);
  });
});

describe("Plan vs Actual rows", () => {
  const plan = planLines([job({}), job({ qty: 3 }), job({ machine: "Laying 5", process: "Laying", qty: 4 }), job({ day: "2026-12-15" }), job({ machine: "Armouring 5", feedStatus: "halt" })], "2026-12-14", sec);
  it("sums the card's jobs of the date per machine · order · stage (halted jobs plan nothing)", () => {
    expect(plan).toHaveLength(2);
    expect(plan.find((p) => p.machine === "Extruder 22")?.plan).toBe(8);
  });
  it("leaves every actual and code blank while the source is not connected; no reason asked", () => {
    const rows = compareDay(plan, null, [], 95, sec);
    expect(rows.every((r) => r.actual === null && r.code === "" && !r.needs)).toBe(true);
  });
  it("adds both shifts, marks lines produced but not planned, and finds reasons pending", () => {
    const rows = compareDay(
      plan,
      [
        { machine: "Extruder 22", prodOrder: "P726Y-00100", stage: "Insulation", shift: "D", qty: 3 },
        { machine: "Extruder 22", prodOrder: "P726Y-00100", stage: "Insulation", shift: "N", qty: 2 },
        { machine: "Sioplas 4", prodOrder: "P726Y-00200", stage: "Insulation", shift: "D", qty: 1 },
      ],
      [why({})],
      95,
      sec,
    );
    const e = rows.find((r) => r.machine === "Extruder 22")!;
    expect(e).toMatchObject({ actual: 5, diff: -3, code: "Short", needs: true, pending: false });
    expect(rows.find((r) => r.machine === "Laying 5")).toMatchObject({ actual: 0, code: "Not run", pending: true });
    expect(rows.find((r) => r.machine === "Sioplas 4")).toMatchObject({ plan: 0, code: "Not in plan", pending: true });
    const md = machineDays(rows, rows, 95);
    expect(md.find((m) => m.machine === "Extruder 22")).toMatchObject({ plan: 8, actual: 5, pending: 0 });
    const days = [{ day: "2026-12-14", rows }];
    expect(reasonSummary(days, PVA_DEFAULTS.reasons).find((r) => r.reason === "Power cut")).toMatchObject({ times: 1, qtyLost: 3, machineDays: 1, machines: ["Extruder 22"] });
    expect(trend(days)[0]).toMatchObject({ plan: 12, actual: 6, short: 3, entered: 1, pending: 2 });
  });
});

describe("Plan vs Actual entry", () => {
  it("locks only when the MD has set the shift end and the entry limit; the night shift ends next morning", () => {
    expect(lockAt("2026-12-14", "D", PVA_DEFAULTS)).toBeNull();
    const r = { shiftEnd: { D: "20:00", N: "08:00" }, entryLimitH: 2 };
    expect(lockAt("2026-12-14", "D", r)?.toISOString()).toBe("2026-12-14T16:30:00.000Z");
    expect(lockAt("2026-12-14", "N", r)?.toISOString()).toBe("2026-12-15T04:30:00.000Z");
  });
  it("shows a supervisor only his machines, the MD and section heads all", () => {
    expect(hasMachine(["Extruder", "Laying 5"], "Extruder 22")).toBe(true);
    expect(hasMachine(["Extruder", "Laying 5"], "Laying 7")).toBe(false);
    expect(pvaMachinesFor({ email: "S@x.com", role: "viewer" }, { email: "s@x.com", parts: [], pvaMachines: ["Extruder"] })).toEqual(["Extruder"]);
    expect(pvaMachinesFor({ email: "a@x.com", role: "director" }, null)).toEqual(["*"]);
    expect(pvaMachinesFor({ email: "z@x.com", role: "viewer" }, null)).toEqual([]);
    expect(isPvaHead(cleanMachines([" Extruder ", "*", ""]))).toBe(true);
    expect(cleanMachines(["Laying 5", " Laying 5", ""])).toEqual(["Laying 5"]);
  });
});

describe("Plan vs Actual card (template)", () => {
  it("prints PROVISIONAL, both pages, and blanks where no source is connected", () => {
    const rows = compareDay(planLines([job({})], "2026-12-14", sec), null, [], null, sec);
    const html = renderPva({ day: "2026-12-14", cardNo: 6, watermark: null, actualAt: null, rows, month: rows, period: [{ day: "2026-12-14", rows }], rules: PVA_DEFAULTS });
    expect(html).toContain("Plan vs Actual (PROVISIONAL) · Production Card No. 6 · Page 1 of 2");
    expect(html).toContain("Page 2 of 2");
    expect(html).toContain("Plan vs Actual – 14-Dec-26");
    expect(html).toContain("Deviation reasons – period summary");
    expect(html).toContain("Empty drum not available");
    expect(html).toContain("MD to set");
    expect(html).not.toMatch(/\{\{/);
  });
});
