import { describe, expect, it } from "vitest";
import { chainFor, partyKey, scMcIcChains } from "../../lib/sales/sc-mc-ic.ts";

const sc = [{ "Contract Number": "S426Y-00120", "Item Code": "FG10", "Customer Name": "G.R.INFRAPROJECTS LTD.", "Quotation Number": "LQ26Y-00790", "Party Order No": "7300002983(BRIJ)." }];
const mc = [
  { "Manufacturing Clearance No": "L126Y-00248", "Contract No": "S426Y-00120", "Item Code": "FG10", "Customer Name": "G R INFRAPROJECTS LIMITED", "Production Order No": "P726Y-00235, P726Y-00311", "OFFER NUMBER": "O126Y-659", "DI NO": "0", "Manufacturing clearance Qty": "3.55" },
  { "Manufacturing Clearance No": "L126Y-00999", "Contract No": "S426Y-00120", "Item Code": "FG10", "Customer Name": "OTHER LTD" },
  { "Manufacturing Clearance No": "L126Y-00500", "Contract No": "S426Y-00777", "Item Code": "FG10", "Customer Name": "X" },
];
const ic = [
  { "Insp Offer No": "O126Y-659", "Sales Order No": "L126Y-00248", "Item Code": "FG10", "Contract No": "S426Y-00120", "Insp Entry No": "0", "DI No": "0", "Insp Offer Qty": "3.55", "Cancel Offer Qty": "0" },
  { "Insp Offer No": "O126Y-600", "Sales Order No": "L126Y-00100", "Item Code": "FG10", "Contract No": "S426Y-00120", "Insp Entry No": "I126Y-50", "DI No": "D126Y-1245", "Insp Offer Qty": "5", "Insp Entry Qty": "5", "DI Qty": "5" },
];

describe("SC / MC / IC chain", () => {
  it("matches party names whatever the company form or dots", () => {
    expect(partyKey("G.R.INFRAPROJECTS LTD.")).toBe(partyKey("G R INFRAPROJECTS LIMITED"));
  });
  it("joins contract -> MC (contract + item + party) -> production orders and offers -> inspection -> DI", () => {
    const { chains, orphanMcs } = scMcIcChains(sc, mc, ic);
    const c = chainFor(chains, "s426y-00120", "fg10")!;
    expect(c.mcs.map((m) => m.mcNo)).toEqual(["L126Y-00248"]);
    expect(c.prodOrders).toEqual(["P726Y-00235", "P726Y-00311"]);
    expect(c.offerNos).toEqual(["O126Y-600", "O126Y-659"]);
    expect(c.inspNos).toEqual(["I126Y-50"]);
    expect(c.diNos).toEqual(["D126Y-1245"]);
    expect(c.flags).toEqual([
      "MC L126Y-00999 is for OTHER LTD, the contract for G.R.INFRAPROJECTS LTD.",
      "Offer O126Y-600 is on MC L126Y-00100, which is not an MC of this contract line",
    ]);
    expect(orphanMcs.map((m) => m["Manufacturing Clearance No"])).toEqual(["L126Y-00999", "L126Y-00500"]);
  });
});
