// The "SC / MC / IC REPORT" sheet (sheet_snapshot SC_MC_IC, three ERP reports, 17-Dec-26) joined into one chain per
// contract line (user, 18-Dec-26):
//   contract line (SC: Contract Number + Item Code)
//   -> MC lines   (MC: Contract No + Item Code, and the same party: Customer Name)
//        -> branch 1: production orders written on the MC line (Production Order No, comma separated)
//        -> branch 2: inspection offers (IC: Sales Order No = the MC + Item Code; else Contract No + Item Code)
//              -> inspection entry (Insp Entry No) -> DI (DI No) -> invoice (sale bill sheet, Contract + Item Code)
// The ERP writes 0 for blank; several numbers stand in one cell with commas. Pure.

type Row = Record<string, unknown>;

const s = (v: unknown) => {
  const t = (v === null || v === undefined ? "" : String(v)).trim();
  return t === "0" ? "" : t;
};
const n = (v: unknown) => {
  const x = Number(s(v).replace(/,/g, ""));
  return Number.isFinite(x) ? x : 0;
};
/** "P726Y-00235, P726Y-00311" -> both; 0 and blanks dropped. */
export const many = (v: unknown) => [...new Set(s(v).split(/[\s,;&]+/).map((x) => x.trim().toUpperCase()).filter((x) => x && x !== "0"))];
const key = (a: unknown, b: unknown) => `${s(a).toUpperCase()}|${s(b).toUpperCase()}`;
/** Party names compared on letters and digits only, and without the company form ("LTD", "LIMITED", "PVT", "PRIVATE"). */
export const partyKey = (v: unknown) => s(v).toUpperCase().replace(/\b(PVT|PRIVATE|LTD|LIMITED|CO|COMPANY|THE)\b/g, "").replace(/[^A-Z0-9]/g, "");

export type McOfChain = { mcNo: string; mcDate: string; party: string; qty: number; produced: number; offered: number; inspected: number; di: number; invoiced: number; prodOrders: string[]; offerNos: string[]; diNos: string[] };
export type OfferOfChain = { offerNo: string; offerDate: string; mcNo: string; proposedDate: string; offered: number; inspected: number; inspNo: string; inspDate: string; diNos: string[]; di: number; invoiced: number };
export type ContractChain = {
  contractNo: string; itemCode: string; party: string; quotationNo: string; poNo: string;
  mcs: McOfChain[]; offers: OfferOfChain[];
  /** All of each, without repeats. */
  prodOrders: string[]; offerNos: string[]; inspNos: string[]; diNos: string[];
  /** Where the sheet does not join cleanly. */
  flags: string[];
};

/** One chain per SC line; MC and IC lines no SC line takes are returned apart. */
export function scMcIcChains(sc: Row[], mc: Row[], ic: Row[]): { chains: Map<string, ContractChain>; orphanMcs: Row[]; orphanOffers: Row[] } {
  const mcBy = Map.groupBy(mc, (r) => key(r["Contract No"], r["Item Code"]));
  const icByMc = Map.groupBy(ic, (r) => key(r["Sales Order No"], r["Item Code"]));
  const icByContract = Map.groupBy(ic, (r) => key(r["Contract No"], r["Item Code"]));
  const usedMc = new Set<Row>(), usedIc = new Set<Row>();
  const chains = new Map<string, ContractChain>();
  for (const r of sc) {
    const contractNo = s(r["Contract Number"]).toUpperCase(), itemCode = s(r["Item Code"]).toUpperCase();
    if (!contractNo || !itemCode) continue;
    const party = s(r["Customer Name"]);
    const flags: string[] = [];
    const mine = (mcBy.get(key(contractNo, itemCode)) ?? []).filter((m) => {
      const same = !party || !s(m["Customer Name"]) || partyKey(m["Customer Name"]) === partyKey(party);
      if (!same) flags.push(`MC ${s(m["Manufacturing Clearance No"])} is for ${s(m["Customer Name"])}, the contract for ${party}`);
      return same;
    });
    const mcs: McOfChain[] = mine.map((m) => {
      usedMc.add(m);
      return {
        mcNo: s(m["Manufacturing Clearance No"]).toUpperCase(), mcDate: s(m["Manufacturing Clearance Date"]), party: s(m["Customer Name"]),
        qty: n(m["Manufacturing clearance Qty"]), produced: n(m["Production Qty"]), offered: n(m["Offer Qty"]), inspected: n(m["Insp Qty"]), di: n(m["DI Qty"]), invoiced: n(m["Invoice Qty"]),
        prodOrders: many(m["Production Order No"]), offerNos: many(m["OFFER NUMBER"]), diNos: many(m["DI NO"]),
      };
    });
    // Offers: through each MC first, then any on the contract + item the MCs did not bring.
    const icRows = [...new Set([...mcs.flatMap((m) => icByMc.get(key(m.mcNo, itemCode)) ?? []), ...(icByContract.get(key(contractNo, itemCode)) ?? [])])];
    const offers: OfferOfChain[] = icRows.map((i) => {
      usedIc.add(i);
      return {
        offerNo: s(i["Insp Offer No"]).toUpperCase(), offerDate: s(i["Insp Offer Date"]), mcNo: s(i["Sales Order No"]).toUpperCase(), proposedDate: s(i["Inpection Proposed Date"]),
        offered: n(i["Insp Offer Qty"]) - n(i["Cancel Offer Qty"]), inspected: n(i["Insp Entry Qty"]), inspNo: s(i["Insp Entry No"]).toUpperCase(), inspDate: s(i["Insp Entry Date"]),
        diNos: many(i["DI No"]), di: n(i["DI Qty"]) - n(i["DI Cancelled Qty"]), invoiced: n(i["Invoice Qty"]),
      };
    });
    const mcNos = new Set(mcs.map((m) => m.mcNo));
    for (const o of offers) if (o.mcNo && !mcNos.has(o.mcNo)) flags.push(`Offer ${o.offerNo} is on MC ${o.mcNo}, which is not an MC of this contract line`);
    const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort();
    chains.set(key(contractNo, itemCode), {
      contractNo, itemCode, party, quotationNo: s(r["Quotation Number"]).toUpperCase(), poNo: s(r["Party Order No"]), mcs, offers,
      prodOrders: uniq(mcs.flatMap((m) => m.prodOrders)),
      offerNos: uniq([...offers.map((o) => o.offerNo), ...mcs.flatMap((m) => m.offerNos)]),
      inspNos: uniq(offers.map((o) => o.inspNo)),
      diNos: uniq([...offers.flatMap((o) => o.diNos), ...mcs.flatMap((m) => m.diNos)]),
      flags,
    });
  }
  return { chains, orphanMcs: mc.filter((m) => !usedMc.has(m)), orphanOffers: ic.filter((i) => !usedIc.has(i)) };
}

/** The chain of one contract line. */
export const chainFor = (chains: Map<string, ContractChain>, contractNo: string, itemCode: string) => chains.get(key(contractNo, itemCode)) ?? null;
