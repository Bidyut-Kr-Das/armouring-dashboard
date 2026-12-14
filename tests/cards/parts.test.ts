import { describe, expect, it } from "vitest";
import { cleanParts, partsFor } from "../../lib/cards/parts/access.ts";
import { PART_DEFAULTS, PART_KEYS, partDefaults, partFile } from "../../lib/cards/parts/defaults.ts";
import { machineKey, type Live } from "../../lib/cards/parts/sfg-live.ts";
import { drumInch, fgMoves, m2mByRoute, plannedKg, producedOn, plannedMoves, renderPart, routeOf, unapprovedOrders, type PartInput } from "../../lib/cards/parts/render.ts";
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
  it("names files as the folder structure mail", () => expect(partFile(10, 5, "kgp")).toBe("10_KGP_SFG_Transfer_Card_No5"));
  it("names Poly Park files and pages Poly Park, not KGP (user, 14-Dec-26)", () => {
    expect(partFile(11, 5, "dhulagori")).toBe("11_PolyPark_Control_Tower_Card_No5");
    const html = renderPart(11, { ...input(), header: { ...input().header, plant: "dhulagori" } });
    expect(html).toContain("Poly Park Control Tower");
    expect(html).toContain("Poly Park · issued");
    expect(html).not.toMatch(/Kharagpur · issued|>KGP Control Tower/); // the source sheet keeps its real name
  });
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
  it("reads a drum's flange size in inch, steel drums from mm", () => {
    expect(drumInch("48×20×28×2.25 RDSO")).toBe(48);
    expect(drumInch("STEEL DRUM - 2500×1500×1400")).toBe(98);
    expect(drumInch("")).toBeNull();
  });
  it("makes Part 15 FG drums from the card's finishing jobs and the RM-sheet drum", () => {
    const jobs = [
      job({ jobSpec: "Outer sheath", machine: "Extruder 51", qty: 5, prodOrder: "P1" }),
      job({ jobSpec: "ACSR on FG drums", machine: "Skip 8", qty: 60, prodOrder: "P2", day: "2026-12-13" }),
      job({ jobSpec: "Inner sheath", machine: "Extruder 52", qty: 5, prodOrder: "P1" }),
      job({ jobSpec: "Outer sheath", machine: "Extruder 52", qty: 2, prodOrder: "P3" }),
    ];
    const drums = [{ prodOrder: "P1", drumSize: "68×34×36×3", drumKm: 0.5 }, { prodOrder: "P2", drumSize: "43×15×28×2.25", drumKm: 2.5 }];
    expect(fgMoves(jobs, drums, 50)).toEqual([
      { day: "2026-12-13", machine: "Skip 8", prodOrder: "P2", what: "ABC · 4C x 35", drums: 24, drumSize: "43×15×28×2.25", lengthM: 2500, handling: "Forklift" },
      { day: "2026-12-14", machine: "Extruder 51", prodOrder: "P1", what: "ABC · 4C x 35", drums: 10, drumSize: "68×34×36×3", lengthM: 500, handling: "Hydra" },
      { day: "2026-12-14", machine: "Extruder 52", prodOrder: "P3", what: "ABC · 4C x 35", drums: null, drumSize: "", lengthM: null, handling: "" },
    ]);
    const html = renderPart(15, input({ jobs, tables: { sfgOrders: [], lines: [], drums, bom: [] } as unknown as PartInput["tables"] }));
    expect(html).toContain("Fill drum size · P3");
    expect(html).toContain("34 drums");
  });
  it("fills Part 11 machines with the card's men and Part 13 material codes from the BOM", () => {
    const jobs = [job({ machine: "Extruder 22", qty: 10, materials: [{ material: "PVC", kg: 500 }] })];
    expect(renderPart(11, input({ jobs, men: { "Extruder 22": 4 } }))).toMatch(/Extruder 22<\/td><td>Y<\/td><td class=n>4</);
    const t = { sfgOrders: [], lines: [], drums: [], bom: [{ sfgBom: "B", lineNo: 1, materialCode: "RP01", material: "PVC", kgPerKm: 50 }] } as unknown as PartInput["tables"];
    expect(renderPart(13, input({ jobs, tables: t }))).toMatch(/PVC<\/td><td>RP01<\/td><td class=n>500<\/td>/);
  });
  describe("live SFG stock movement (user 14-Dec-26)", () => {
    const mv = (o: Partial<Live["rows"][number]>) => ({ item: "", nature: "SM", godown: "", day: "2026-12-13", tn: "M2M", recd: 0, issued: 1, count: 1, ...o });
    it("matches card machines to Kharagpur godowns", () => {
      expect(machineKey("Skip (12+7)-2")).toBe(machineKey("SKIP MACHINE (12+7) - 2 KGP WIP P0061"));
      expect(machineKey("MS-14")).toBe(machineKey("MULTISTRAND NO-14 (37 BOBBIN) KGP WIP - P0061"));
      expect(machineKey("DT-9")).toBe(machineKey("DRUM TWISTER NO.-9 KGP WIP - P0061"));
      expect(machineKey("WD14")).toBe(machineKey("WIRE DRAWING NO - 14 KGP - WIP P0061"));
      expect(machineKey("Boiler 7")).toBeNull();
    });
    it("counts M2M drums per route over 10 days, MS-11 on its own route, unknown routes blank", () => {
      const live: Live = { at: "", day: "2026-12-14", rows: [
        mv({ godown: "MULTI STRAND NO.-11 KGP WIP - P0061", count: 4 }),
        mv({ godown: "MULTISTRAND NO-14 (37 BOBBIN) KGP WIP - P0061", count: 3, day: "2026-12-12" }),
        mv({ godown: "MULTISTRAND NO-14 (37 BOBBIN) KGP WIP - P0061", count: 2 }),
        mv({ godown: "MULTISTRAND NO-1 WIP - P0003", count: 50 }),
        mv({ godown: "SKIP MACHINE NO-8 KGP WIP - P0061", count: 9, day: "2026-11-01" }),
      ] };
      const r = m2mByRoute(PART_DEFAULTS.routes, live);
      expect(r[0]).toEqual({ avg: 0.5, peak: 3 });
      expect(r[5]).toEqual({ avg: 0.4, peak: 4 });
      expect(r[4]).toBeNull();
    });
    it("takes production of the last complete SFG day in the card period, blank for machines SFG does not keep", () => {
      const jobs = [job({ machine: "Extruder 22" }), job({ machine: "Laying 7" }), job({ machine: "Boiler 7" })];
      const live: Live = { at: "", day: "2026-12-14", rows: [
        mv({ tn: "PROD", godown: "EXTRUDER NO-22 KGP WIP - P0061", recd: 5, day: "2026-12-13" }),
        mv({ tn: "PROD", godown: "EXTRUDER NO-22 KGP WIP - P0061", recd: 9, day: "2026-12-14" }),
        mv({ tn: "M2M", godown: "LAYING MACHINE NO-7 KGP WIP - P0061" }),
      ] };
      const p = producedOn(jobs, live, "2026-12-12", "2026-12-31");
      expect(p.day).toBe("2026-12-13");
      expect([...p.qty]).toEqual([["Extruder 22", 5]]);
      expect([...p.seen]).toEqual(["Extruder 22", "Laying 7"]);
    });
  });
});
