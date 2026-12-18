import { describe, expect, it } from "vitest";
import { fillMissing, inputChanges, snapshotData } from "../../lib/cards/snapshot.ts";
import type { Clone } from "../../lib/cards/clone.ts";
import type { Tables } from "../../lib/cards/sources.ts";

describe("source snapshots", () => {
  it("logs a PD/Done edit with its old and new value, and nothing for unchanged or new lines", () => {
    const before = [
      { line_id: "P726Y-00294||SP26Y-00204||B1||MC1", done: "0", prod_done: "11.1", updated_at: "2026-11-28T10:00:00", updated_by: "A" },
      { line_id: "P726Y-00295||SP26Y-00204||B2||MC2", done: "0", prod_done: "5", updated_at: "2026-11-27T10:00:00", updated_by: "A" },
    ];
    const after = [
      { ...before[0], prod_done: "14.2", updated_at: "2026-11-29T09:12:00", updated_by: "JAYANTA" },
      before[1],
      { line_id: "P726Y-00309||L1||B3||MC3", done: "1", prod_done: "0" },
    ];
    expect(inputChanges(before, after)).toEqual([
      { lineId: "P726Y-00294||SP26Y-00204||B1||MC1", updatedAt: "2026-11-29T09:12:00", updatedBy: "JAYANTA", oldDone: "0", newDone: "0", oldPd: "11.1", newPd: "14.2" },
    ]);
  });

  it("keeps SFG's raw records of the planned orders only", () => {
    const tables = { lines: [{ prodOrder: "P726Y-00294" }] } as unknown as Tables;
    const clone = {
      inputs: [{ line_id: "P726Y-00294||a||b||c" }, { line_id: "P726Y-00001||a||b||c" }],
      ed: { cfg: {}, sums: [{ lk: "P726Y-00294||a||b||c", part: 0, qty: 1 }, { lk: "P726Y-00001||a||b||c", part: 0, qty: 2 }] },
      splits: { "P726Y-00294||a||b||c": [], "P726Y-00001||a||b||c": [] },
    } as unknown as Clone;
    const d = snapshotData(tables, clone);
    expect([d.inputs.length, d.ed.length, Object.keys(d.splits)]).toEqual([1, 1, ["P726Y-00294||a||b||c"]]);
  });
});

describe("fillMissing (MD 18-Dec-26)", () => {
  const line = (prodOrder: string, sfgBom: string) => ({ prodOrder, fgType: "HT", stage: "CONDUCTOR", sfgCode: "C", sfgItem: "400 SQ. MM. COMPACT CONDUCTOR", netQty: 26.7, doneQty: 0, balance: 26.7, scope: null, sfgBom });
  const t = (lines: ReturnType<typeof line>[], boms: string[]) =>
    ({ lots: [], orders: [], lines, drums: [], sfgOrders: lines.map((l) => ({ prodOrder: l.prodOrder, mcNo: null, party: null, fgItem: null, orderDate: null, approved: "Yes" })), bom: boms.map((b) => ({ sfgBom: b, lineNo: 1, materialCode: "M", material: "Al", kgPerKm: 1 })), rm: [], men: [] }) as Tables;
  it("takes an approved-lot order the chosen pull lacks from the next pull that has it, with its BOM", () => {
    const base = t([line("P726Y-1", "B1")], ["B1"]);
    const r = fillMissing(base, ["P726Y-1", "P126Y-01222"], [{ sfgPulledAt: "x", tables: t([], []) }, { sfgPulledAt: "18 Dec 16:01", tables: t([line("P126Y-01222", "B2"), line("P1-OTHER", "B3")], ["B2", "B3"]) }]);
    expect(r.tables.lines.map((l) => l.prodOrder)).toEqual(["P726Y-1", "P126Y-01222"]);
    expect(r.tables.bom.map((b) => b.sfgBom)).toEqual(["B1", "B2"]);
    expect(r.filled).toEqual([{ pulledAt: "18 Dec 16:01", orders: ["P126Y-01222"] }]);
  });
});
