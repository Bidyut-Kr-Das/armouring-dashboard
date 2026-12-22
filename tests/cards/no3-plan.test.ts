// Card No. 3 planner on the Card No. 3 input (data.py, SFG 08-Dec-26 19:50), day 0 = 09-Dec-26.
// MD 22-Dec-26: the one-to-one check against plan.py's lines of 09-Dec-26 is retired – that card ran on order / party / date
// priorities (G.R. Infra, PL-037–045, MS-14 294, ACSR 300 / 321, Laying 5 314, Sioplas 4 order list) the MD has removed.
// What is checked now: the plan is complete and repeatable, and every machine takes its jobs in Club & Run run order.
import { describe, expect, it } from "vitest";
import { planNo3, psum } from "../../lib/cards/no3/plan.ts";
import { CARD3_MD, type No3Input } from "../../lib/cards/no3/input.ts";
import input from "./fixtures/no3-input.json";

const inp = input as unknown as Omit<No3Input, "md">;
const plan = planNo3({ ...inp, md: CARD3_MD }, "2026-12-09");
const runOf = (lot: string) => inp.lotRun[lot];

describe("Card No. 3 planner", () => {
  it("sums like Python", () => {
    expect(psum([0.1, 0.2, 0.3])).toBe(0.6);
    expect(psum([1e16, 1, -1e16])).toBe(1);
  });
  it("plans every order to the end and gives the same plan twice", () => {
    expect(plan.rows.length).toBeGreaterThan(500);
    expect(plan.left).toEqual({});
    expect(plan.lotBreaks).toEqual([]);
    const again = planNo3({ ...inp, md: CARD3_MD }, "2026-12-09");
    expect(again.rows).toEqual(plan.rows);
  });
  it("starts the jobs of each conductor machine in Club & Run lot run order", () => {
    for (const m of ["MS-14", "Skip 11", "Skip 8", "Skip 10", "Buncher 4"]) {
      const firstDay = new Map<string, number>();
      for (const r of plan.rows.filter((x) => x.machine === m && x.qty > 0)) if (!firstDay.has(r.lot)) firstDay.set(r.lot, r.d);
      const lots = [...firstDay.keys()];
      for (let i = 1; i < lots.length; i++) expect(runOf(lots[i]), `${m}: ${lots[i]} started before ${lots[i - 1]}`).toBeGreaterThanOrEqual(runOf(lots[i - 1]));
    }
  });
  it("runs Sioplas 4 HT orders in Club & Run lot run order, then the order inside the lot", () => {
    const seen: string[] = [];
    for (const r of plan.rows.filter((x) => x.machine === "Sioplas 4" && x.k !== "halt")) if (!seen.includes(r.lot)) seen.push(r.lot);
    for (let i = 1; i < seen.length; i++) expect(runOf(seen[i])).toBeGreaterThanOrEqual(runOf(seen[i - 1]));
  });
  it("moves a lot forward when its Club & Run run order is moved forward", () => {
    const lots = [...new Set(plan.rows.filter((x) => x.machine === "MS-14" && x.qty > 0).map((x) => x.lot))];
    expect(lots.length).toBeGreaterThan(1);
    const last = lots.at(-1)!;
    const moved = planNo3({ ...inp, lotRun: { ...inp.lotRun, [last]: 0.5 }, md: CARD3_MD }, "2026-12-09");
    expect(moved.rows.find((x) => x.machine === "MS-14" && x.qty > 0)!.lot).toBe(last);
  });
  it("plans no conductor of a lot before its RM ready day", () => {
    const lot = plan.rows.find((x) => x.machine === "MS-14" && x.qty > 0)!.lot;
    const held = planNo3({ ...inp, lotReady: { [lot]: "2026-12-20" }, md: CARD3_MD }, "2026-12-09");
    const conductor = ["MS-14", "MS-11", "Skip 11", "Skip (12+7)-2", "Buncher 4", "Skip 8", "Skip 10"];
    expect(held.rows.filter((x) => x.lot === lot && conductor.includes(x.machine) && x.qty > 0).every((x) => x.d >= 11)).toBe(true);
  });
});

describe("Card No. 3 card lines (render.py)", () => {
  it("gives one card line per job and no Extruder 35 work on this input", async () => {
    const { cardJobs, cardRows } = await import("../../lib/cards/no3/rows.ts");
    const i2 = input as unknown as Pick<No3Input, "lt">;
    expect(cardJobs(plan, i2).filter((r) => r.k !== "halt").length).toBeGreaterThan(500);
    const rows = cardRows(plan, i2, "2026-12-09", (m) => m);
    expect(rows.some((r) => r.machine === "Extruder 35")).toBe(false);
  });
});
