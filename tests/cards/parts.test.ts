import { describe, expect, it } from "vitest";
import { cleanParts, partsFor } from "../../lib/cards/parts/access.ts";
import { PART_DEFAULTS, PART_KEYS, partDefaults, partFile } from "../../lib/cards/parts/defaults.ts";
import { plannedKg, plannedMoves, renderPart, routeOf, unapprovedOrders, type PartInput } from "../../lib/cards/parts/render.ts";
import type { PlanRow } from "../../lib/cards/sheet.ts";

const job = (o: Partial<PlanRow>): PlanRow => ({ version: "", rowNo: 1, day: "2026-12-14", process: "Insulation", machine: "Extruder 22", prodOrder: "P726Y-00100", mc: "", partyCable: "ABC · 4C x 35", lot: "", qty: 5, unit: "km", sizeCore: "", material: "", feed: "", feedStatus: "ok", job: "", materials: [], timeUsed: 0, feeds: [], labels: [], ...o }) as PlanRow;
const input = (o: Partial<PartInput> = {}): PartInput => ({
  header: { cardNo: 5, issueDate: "2026-12-12", rev: 1, dataTime: "12-Dec-26 18:40", d0: "2026-12-13", periodEnd: "2026-12-27", watermark: null },
  defaults: PART_DEFAULTS, jobs: [], tables: null, sfgAt: null, ...o,
});

describe("Production Cards access (MD 12-Dec-26)", () => {
  it("gives a listed person only his parts, nothing to others, all to directors", () => {
    expect([...partsFor({ email: "Mukesh.Sharma@laserpowerinfra.com", role: "viewer" }, { email: "mukesh.sharma@laserpowerinfra.com", parts: ["1", "2", "4", "13"] })]).toEqual(["1", "2", "4", "13"]);
    expect(partsFor({ email: "x@y.com", role: "viewer" }, null).size).toBe(0);
    expect(partsFor({ email: "deepak@laserpowerinfra.com", role: "viewer" }, { email: "deepak@laserpowerinfra.com", parts: ["*"] }).size).toBe(PART_KEYS.length);
    expect(partsFor({ email: "a@b.com", role: "director" }, null).size).toBe(PART_KEYS.length);
    expect(partsFor(null, { email: "a@b.com", parts: ["1"] }).size).toBe(0);
  });
  it("cleans a list to known keys in folder order, and to * when every part is ticked", () => {
    expect(cleanParts(["13", "bogus", "1"])).toEqual(["1", "13"]);
    expect(cleanParts([...PART_KEYS])).toEqual(["*"]);
    expect(cleanParts([])).toEqual([]);
  });
});

describe("Parts 10–15 (MD 12-Dec-26)", () => {
  it("names files as the folder structure mail", () => expect(partFile(10, 5)).toBe("10_KGP_SFG_Transfer_Card_No5"));
  it("lets a rules version override a default, keeps the rest", () => {
    const d = partDefaults({ parts: { consumptionLimitPct: 3 } });
    expect(d.consumptionLimitPct).toBe(3);
    expect(d.fgForkliftMaxInch).toBe(50);
  });
  it("finds the handling of a move from the route table", () => {
    expect(routeOf(PART_DEFAULTS.routes, "Skip 8", "Extruder 22")?.handling).toBe("Hydra");
    expect(routeOf(PART_DEFAULTS.routes, "Extruder 35", "Laying 7")?.handling).toBe("Forklift");
    expect(routeOf(PART_DEFAULTS.routes, "Laying 5", "Skip 8")).toBeNull();
  });
  it("makes Part 10 moves from jobs fed by another machine, drums blank", () => {
    const jobs = [job({ feeds: [{ item: "core", source: "MACHINE", fromMachine: "Skip 10" }] }), job({ feeds: [{ item: "x", source: "STOCK" }] })];
    const m = plannedMoves(jobs, PART_DEFAULTS.routes);
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ from: "Skip 10", to: "Extruder 22", handling: "Hydra", drums: null });
  });
  it("adds planned kg per material for Part 13", () => {
    expect(plannedKg([job({ materials: [{ material: "PVC", kg: 10 }] }), job({ materials: [{ material: "PVC", kg: 5 }, { material: "Al", kg: 20 }] })])).toEqual([["Al", 20], ["PVC", 15]]);
  });
  it("lists P7 orders not approved for Part 14 with stage balances", () => {
    const t = {
      sfgOrders: [
        { prodOrder: "P726Y-00345", mcNo: "SP26Y-00240", orderDate: new Date("2026-12-10T00:00:00Z"), party: "LASER", fgItem: "4C x 35", approved: "No" },
        { prodOrder: "P726Y-00300", mcNo: null, orderDate: null, party: null, fgItem: null, approved: "Yes" },
        { prodOrder: "P126Y-00001", mcNo: null, orderDate: null, party: null, fgItem: null, approved: "No" },
      ],
      lines: [
        { prodOrder: "P726Y-00345", fgType: null, stage: "CONDUCTOR", sfgCode: "", sfgItem: "", netQty: 2.34, doneQty: 0, balance: 2.34, scope: null, sfgBom: null },
        { prodOrder: "P726Y-00345", fgType: null, stage: "FG", sfgCode: "", sfgItem: "", netQty: 0.58, doneQty: 0, balance: 0.58, scope: null, sfgBom: null },
      ],
      drums: [],
    } as unknown as PartInput["tables"];
    const u = unapprovedOrders(t, "2026-12-12");
    expect(u).toHaveLength(1);
    expect(u[0]).toMatchObject({ prodOrder: "P726Y-00345", condBal: 2.34, fgBal: 0.58, insBal: null, days: 2 });
  });
  it("prints every part from the template with blanks where no source is connected", () => {
    for (const no of [10, 11, 12, 13, 14, 15]) {
      const html = renderPart(no, input());
      expect(html).toContain("Production Card No. 5 · Page 1 of");
      expect(html).toContain("ACTION REQUIRED");
      expect(html).toContain("#1c3a6b");
      expect(html).not.toMatch(/\{\{/);
    }
    expect(renderPart(11, input())).toContain("Sujoy Chowdhury");
    expect(renderPart(12, input())).toContain("Instruction: Mukesh · Debika · Kamlesh · ");
    expect(() => renderPart(9, input())).toThrow();
  });
});
