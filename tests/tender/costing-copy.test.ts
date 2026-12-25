import { describe, expect, it } from "vitest";
import { costingPatch, type CostingRow } from "../../lib/tender/costing-copy";

const row = (docketNumber: string, over: Partial<CostingRow> = {}): CostingRow => ({
  docketNumber, attachmentUrl: null, cvaValue: null, proposedErpItemName: null, proposedQty: null, priceBasis: null, aluminiumPrice: null, aluminiumAlloyPrice: null,
  copperTapePrice: null, extrudedSemiconductivePrice: null, htXlpePrice: null, pvcTypeSt2Price: null, galvanisedSteelFlatStripPrice: null, fillerPrice: null, ...over,
});

describe("costing copy from laser-tender (lib/tender/costing-copy.ts)", () => {
  it("fills what is empty here, keeps ours, flags a differing pair", () => {
    expect(costingPatch(row("A", { attachmentUrl: " - ", cvaValue: "" }), row("A", { attachmentUrl: "ENC1.x", cvaValue: "12", aluminiumPrice: 240 }))).toEqual({
      patch: { attachmentUrl: "ENC1.x", cvaValue: "12", aluminiumPrice: 240 }, differs: false,
    });
    expect(costingPatch(row("A", { attachmentUrl: "https://ours", aluminiumPrice: 0 }), row("A", { attachmentUrl: "https://theirs", aluminiumPrice: 0, priceBasis: "-" }))).toEqual({ patch: {}, differs: true });
    expect(costingPatch(row("A", { cvaValue: "12 " }), row("A", { cvaValue: "12" }))).toEqual({ patch: {}, differs: false });
  });
});
