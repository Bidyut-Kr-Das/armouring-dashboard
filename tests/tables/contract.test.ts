// Sales contract, MC and inspection offers from the sheet "SC / MC / IC REPORT": the joins and the step each line waits at. Values are made up.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, expect, it } from "vitest";
import type { Prisma } from "../../lib/generated/prisma/client.ts";
import { CONTRACT_TABLES } from "../../lib/tables/defs-contract.ts";
import type { SqlTableDef } from "../../lib/tables/defs.ts";
import { tableFor } from "../../lib/tables/own.ts";
import { defaultParams } from "../../lib/tables/params.ts";
import { fetchFacet, fetchRows } from "../../lib/tables/query.ts";
import { replaceTab } from "../../lib/tender/sync/gsheets.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { schemaSql } from "../tender/_schema.ts";

const pg = new PGlite();
const env = { client: { $queryRaw: async <T,>(q: Prisma.Sql) => (await pg.query(q.text, q.values as unknown[])).rows as T }, since: new Date(0) } as Parameters<typeof fetchRows>[2];
const read = (t: keyof typeof CONTRACT_TABLES, o: object = {}) => fetchRows(CONTRACT_TABLES[t], { ...defaultParams(CONTRACT_TABLES[t], "FLOW", ""), ...o }, env);
const load = (tab: string, rows: Record<string, string>[]) => replaceTab(pg as unknown as Db, "SC_MC_IC", tab, rows.map((data, i) => ({ row_no: i + 2, data })));

/** A contract line whose quantity went this far: MC, offered, inspected, DI, invoiced. */
const sc = (no: string, item: string, qty: number, [mc, offer, insp, di, inv]: number[], o: Record<string, string> = {}) => ({
  "Contract Number": no, "Item Code": item, "Item Name": "CABLE", "Customer Name": "ALPHA", "Contract Date": "26-Jul-2025", "Order Valid Upto": "15-Jul-2026", "Closed Flag": "0", "Contract Qty": String(qty), "Net Contract Qty": String(qty), Rate: "100",
  "Mfg Clrn Qty": String(mc), "Balance Contract Qty": String(qty - mc), "Pending Offer Against MC": String(mc - offer), "Pending DI Against Inspection": String(di - insp), "Pending DI Against Contract": String(qty - di),
  "Balance Dispatch Qty(Contract)": String(qty - inv), "Cancelled Qty": "0", "Invoice Qty": String(inv), "Basic Value": "20000000", ...o });

beforeAll(async () => {
  await pg.exec(schemaSql());
  for (const m of ["20261210090000_business_flow", "20261210092000_business_flow_costs_mails"]) await pg.exec(readFileSync(`prisma/migrations/${m}/migration.sql`, "utf8"));
  await load("SC REPORT", [
    sc("C1", "A", 100, [80, 60, 40, 30, 10]), // something waits at every step
    sc("C1", "B", 100, [100, 100, 100, 100, 99.7]), // 0.3 left of 100: short-close rule, nothing to do
    sc("C2", "A", 10, [0, 0, 0, 0, 0], { "Closed Flag": "Closed Permanently" }),
    sc("C3", "A", 50, [50, 50, 20, 20, 20]),
    sc("C4", "A", 50, [50, 50, 50, 0, 50]), // invoiced without a DI: no DI to issue any more
  ]);
  await load("MC REPORT", [
    { "Manufacturing Clearance No": "M1", "Manufacturing Clearance Date": "01-Aug-26", "Contract No": "C1", "Item Code": "A", "Production Order No": "P1,P2", "DI NO": "0", "Manufacturing clearance Qty": "50", "Production Qty": "50", "Offer Qty": "50", "Insp Qty": "40", "Balance Insp Against Offer": "10", "DI Qty": "30", "Balance DI Qty": "10", "Invoice Qty": "10" },
    { "Manufacturing Clearance No": "M2", "Manufacturing Clearance Date": "02-Aug-26", "Contract No": "C1", "Item Code": "A", "Production Order No": "0", "Manufacturing clearance Qty": "30", "Production Qty": "12.5", "Offer Qty": "10", "Insp Qty": "0", "Balance Insp Against Offer": "10", "DI Qty": "0", "Balance DI Qty": "0", "Invoice Qty": "0" },
    { "Manufacturing Clearance No": "M3", "Manufacturing Clearance Date": "31-Feb-26", "Contract No": "C1", "Item Code": "B", "Production Order No": "P3", "Manufacturing clearance Qty": "100", "Production Qty": "100", "Offer Qty": "100", "Insp Qty": "100", "Balance Insp Against Offer": "0", "DI Qty": "100", "Balance DI Qty": "0", "Invoice Qty": "99.7" },
  ]);
  const ic = (o: Record<string, string>) => ({ "Contract No": "C1", "Item Code": "A", "Sales Order No": "M1", "Cancel Offer Qty": "0", "Balance Offer Qty": "0", "Reject Qty": "0", "Insp Entry Qty": "0", "Insp Entry Date": "0", "Balance to DI qty": "0", "DI Balance Qty": "0", ...o });
  await load("IC REPORT", [
    ic({ "Insp Offer No": "O1", "Insp Offer Date": "03-Apr-2026", "Insp Offer Qty": "50", "Insp Entry Qty": "40", "Reject Qty": "0.5", "Insp Entry Date": "07-Apr-26", "Balance Offer Qty": "9.5" }),
    ic({ "Insp Offer No": "O2", "Insp Offer Date": "12-May-2026", "Insp Offer Qty": "10", "Cancel Offer Qty": "10" }),
    ic({ "Insp Offer No": "O3", "Insp Offer Date": "13-May-2026", "Insp Offer Qty": "10", "Insp Entry Qty": "10", "Balance to DI qty": "4" }),
    ic({ "Insp Offer No": "O4", "Insp Offer Date": "01-May-2026", "Insp Offer Qty": "10", "Insp Entry Qty": "10", "DI Balance Qty": "-0.08", "Contract No": "C9" }),
  ]);
  await pg.query(`INSERT INTO flow_contract_plans (contract_no, item_code, today_va_pct, gone_at) VALUES ('C1', 'A', 21.34, NULL), ('C3', 'A', 9, now())`);
  // booking pending: E1 only; E2 has its contract in ERP by its second quotation, E3 a contract number, E4 went to another party, E5 waits for the order
  for (const [d, q, st, c] of [["E1", "Q1", "ORDER PLACED TO US // no response", null], ["E2", "Q2, Q3", "order received", null], ["E3", "Q4", "order received", "C7"], ["E4", "Q5", "ORDER PLACED TO ANOTHER PARTY", null], ["E5", "Q6", "will send GTP once order received", null], ["E6", "Q7", "ORDER GIVEN TO CAPCON", null]])
    await pg.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "partyName", "accountHolder", "quotationNumber", status, "contractNo") VALUES ($1, now(), $1, 'BETA', 'HOLDER', $2, $3, $4)`, [d, q, st, c]);
  await replaceTab(pg as unknown as Db, "TENDER_DUMP", "CONT DUMP", [{ row_no: 2, data: { QUOTATION_NO: "q3" } }]);
  // the earlier copy: one line the report still has, one it has not
  for (const [id, no] of [["o1", "C1"], ["o2", "C8"]]) await pg.query(`INSERT INTO "SalesContract" (id, "updatedAt", "quotationNumber", "contractNumber", "itemCode", "contractQty", "balanceDispatchQty") VALUES ($1, now(), $1, $2, 'A', '40', '40')`, [id, no]);
}, 60_000);

it("a contract line: the steps it waits at, with its MCs, production orders and inspections joined; the earlier copy only where the report has no line", async () => {
  const { rows, stats } = await read("tq-sales-contract");
  expect(rows.filter((r) => r.waiting === "Contract booking pending")).toEqual([expect.objectContaining({ docket: "E1", customerName: "BETA", quotationNumber: "Q1", ourStaffName: "HOLDER", contractNumber: null, contractQty: null, enquiryStatus: "ORDER PLACED TO US // no response" })]);
  const by = Object.fromEntries(rows.filter((r) => r.contractNumber).map((r) => [`${r.contractNumber} ${r.itemCode}`, r]));
  expect(Object.fromEntries(Object.entries(by).map(([k, r]) => [k, r.waiting]))).toEqual({
    "C1 A": "MC to issue, To offer for inspection, Inspection pending, DI to issue, To dispatch", "C1 B": "Completed", "C2 A": "Closed", "C3 A": "Inspection pending", "C4 A": "Completed", "C8 A": "Not in the latest report" });
  expect(by["C1 A"]).toMatchObject({ contractDate: "2025-07-26", deliveryDate: "2026-07-15", mcNos: "M1, M2", prodOrders: "P1,P2", producedQty: 62.5, offers: 3, lastOffer: "2026-05-13", lastInspection: "2026-04-07", rejectedQty: 0.5,
    balanceContractQty: 20, pendingOfferAgainstMC: 20, pendingInspection: 20, diToIssue: 10, pendingDispatch: 20, basicValue: 2, percentBalContractQty: "90.0%", closedFlag: null });
  expect([by["C1 A"].vaPct, by["C1 B"].vaPct, by["C3 A"].vaPct]).toEqual([21.34, null, null]); // C3's is no longer in the Power BI sheet
  expect(stats?.every((s) => s.info)).toBe(true); // each tile says what it counts
  // VA % only with the Costing columns (user, 23-Dec-26): not in the rows, the rest as it is
  const plain = tableFor(CONTRACT_TABLES["tq-sales-contract"], { role: "user", pages: {} }) as SqlTableDef;
  const seen = await fetchRows(plain, defaultParams(plain, "FLOW", ""), env);
  expect(seen.total).toBe(7); // 6 contract lines and the order not booked
  expect(seen.rows[0]).not.toHaveProperty("vaPct");
  expect(Object.keys(seen.rows[0])).toHaveLength(Object.keys(rows[0]).length - 1);
  expect(tableFor(CONTRACT_TABLES["tq-sales-contract"], { role: "user", pages: { "col:costing": "read" } })!.columns.map((c) => c.key)).toContain("vaPct");
  expect(by["C1 B"].percentBalContractQty).toBe("TO BE SHORT CLOSED");
  expect(stats?.map((s) => s.value)).toEqual([1, 6, 1, 1, 2, 1, 1, 2]);
  expect((await read("tq-sales-contract", { filters: { waiting: ["Inspection pending"] } })).rows.map((r) => r.contractNumber).sort()).toEqual(["C1", "C3"]);
  expect((await fetchFacet(CONTRACT_TABLES["tq-sales-contract"], "waiting", defaultParams(CONTRACT_TABLES["tq-sales-contract"], "FLOW", ""), "", 0, env)).options).toContainEqual({ value: "Inspection pending", count: 2 });
});

it("an MC line and an inspection offer say what they wait for; 0 and an impossible date are blank", async () => {
  const mc = Object.fromEntries((await read("tq-mc-report")).rows.map((r) => [String(r.mcNo), r]));
  expect(Object.fromEntries(Object.entries(mc).map(([k, r]) => [k, r.waiting]))).toEqual({ M1: "Inspection pending, DI to issue, To dispatch", M2: "To produce, To offer for inspection, Inspection pending", M3: "Completed" });
  expect([mc.M1.diNos, mc.M1.mcDate, mc.M2.prodOrders, mc.M3.mcDate]).toEqual([null, "2026-08-01", null, null]);
  const ic = (await read("tq-inspection-offers")).rows;
  expect(Object.fromEntries(ic.map((r) => [r.offerNo, r.status]))).toEqual({ O1: "Inspection pending", O2: "Cancelled", O3: "DI to issue", O4: "Completed" });
  expect(ic.find((r) => r.offerNo === "O2")?.inspDate).toBeNull();
});
