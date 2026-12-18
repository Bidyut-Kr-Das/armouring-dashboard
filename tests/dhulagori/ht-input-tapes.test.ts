import { describe, expect, it } from "vitest";
import type { Clone } from "../../lib/cards/clone";
import { htInputFromClone, planHt, type HtInput } from "../../lib/dhulagori/ht-plan";

/** One SFG feed row of order 592 (TP Western Odisha, 3C × 300 sq mm 33 kV) as the SFG Data API gives it. */
const row = (l3: string, l4: string, name: string, bomId: string, net: number) => ({
  PORD_NO: "P126Y-00592", MC_NO: "L126Y-00238", ACC_NAME: "TP WESTERN ODISHA DISTRIBUTION LIMITED", FG_ITEM_NAME: "3 CORE X 300 SQ. MM. AL/ARM - WIRE (XLPE) - 33 KV",
  FG_LEVEL_4_NAME: "HT POWER CABLE - ARD", APPROVE_STATUS: "APPROVED", SFG_LEVEL_3_NAME: l3, SFG_LEVEL_4_NAME: l4, SFG_NAME: name, SFG_CODE: bomId,
  SFG_BOM: bomId, SFG_NET_ORD_QTY: net, "SFG_REQUIRED_AG_BAL TO PRD FG": net, SFG_UM: "KM",
});
const clone = (sct: string): Clone => ({
  pulledAt: "x", inputs: [], ed: { cfg: {}, sums: [] }, splits: {}, bomData: [], rmStock: [],
  feed: [
    row("SEMI FINISHED", "CORE INSULATED HT", "300 SQ. MM. CORE INSULATED 33kv (CCV)", "B-INS", 3),
    row("SEMI FINISHED", "CORE TAPPED", "300 SQ. MM. CORE TAPPED - 33KV (CCV) (50*.045)", "B-TAP", 3),
    // as in SFG: level 3 "CONDUCTING TAPE", level 4 "SEMI CONDUCTING TAPE"
    row("CONDUCTING TAPE", "SEMI CONDUCTING TAPE", sct, "B-SCT", 3),
  ],
  bom: [
    { BOM_ID: "B-TAP", RM_NAME: "copper tape - 50 x 0.045 mm" },
    { BOM_ID: "B-SCT", RM_NAME: "SEMI CONDUCTIVE WATER SWELLABLE TAPE 50 * 0.30 MM" },
  ],
});

describe("P15 (MD 17-Dec-26): conducting tape on the insulated core goes on the taping machine with the copper tape", () => {
  it("592: copper + semi-conductive water-swellable tape is one taping job – Taping No-1 (No-3 only up to 185 sq mm at 33 kV), not No-2", () => {
    const inp = htInputFromClone(clone("300 SQ. MM. CORE INSULATED 33KV (CCV) (SCT) (TPSODCL-GENERAL)"));
    const tap = inp.orders[0].lines.find((l) => l.stage === "TAPING")!;
    expect(tap.bom).toEqual(["copper tape - 50 x 0.045 mm", "SEMI CONDUCTIVE WATER SWELLABLE TAPE 50 * 0.30 MM"]);
    const q = planHt({ input: inp as HtInput, lots: [{ lotNo: "PL-01", runOrder: 1, approvedByMd: true }], orders: [{ prodOrder: "P126Y-00592", lotNo: "PL-01", runOrderInLot: 1 }], counts: {}, d0: "2026-12-17", days: 10 });
    const route = q.orders[0].routes.find((r) => r.stage === "TAPING")!;
    expect(route.choices.map((c) => `${c.machine} ${c.rate}`)).toEqual(["Taping No-1 6"]);
  });
  it("conducting tape on the conductor stays with the conductor (C12): the taping job keeps its own tapes", () => {
    const inp = htInputFromClone(clone("300 SQ. MM. COMPACT CONDUCTOR (SCT)"));
    expect(inp.orders[0].lines.find((l) => l.stage === "TAPING")!.bom).toEqual(["copper tape - 50 x 0.045 mm"]);
  });
});
