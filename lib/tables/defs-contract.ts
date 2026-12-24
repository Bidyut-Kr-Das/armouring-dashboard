// Sales contract, manufacturing clearance and inspection offers (user, 17-Dec-26): the sheet "SC / MC / IC REPORT" (sheet_snapshot SC_MC_IC), one ERP report a tab.
// How they join: an MC line belongs to the contract line of its Contract No + Item Code (no pair repeats in either tab); an inspection offer to the
// same pair, and to the MC of its Sales Order No + Item Code. A contract line's quantity moves Contract -> MC -> Offer -> Inspection -> DI -> Invoice, and the
// report's balances are the steps between them, so what is waiting at each step follows from the line itself. Its "Pending DI Against Inspection" is
// written the other way round, DI less inspected (-71 = 71 inspected and waiting for a DI); checked against the MC and IC tabs, 17-Dec-26.
import { Prisma } from "../generated/prisma/client.ts";
import type { ColumnDef, SqlTableDef } from "./defs.ts";
import { BOOKING_SQL } from "../tender/booking.ts";
import { textDay, textNum } from "./text-values.ts";

const text = (key: string, label: string, o: Partial<ColumnDef> = {}): ColumnDef => ({ key, label, kind: "text", ...o });
const num = (key: string, label: string): ColumnDef => ({ key, label, kind: "number", format: "plain" });
const dayCol = (key: string, label: string): ColumnDef => ({ key, label, kind: "day" });
const table = (d: Omit<SqlTableDef, "roles" | "defaultSize">): SqlTableDef => ({ defaultSize: 25, roles: [], ...d });

type Map = Record<string, string>;
/** A tab's rows with the named headers as columns; the report writes 0 (and blank) where it has nothing. */
const tab = (name: string, cols: Map) => Prisma.raw(`(SELECT row_no AS "rowNo", ${Object.entries(cols).map(([k, h]) => `nullif(btrim(data->>'${h}'), '') AS "${k}"`).join(", ")}
        FROM sheet_snapshot WHERE sheet_key = 'SC_MC_IC' AND tab_name = '${name}')`);
const words = (keys: string[]) => Prisma.raw(keys.map((k) => `nullif("${k}", '0') AS "${k}"`).join(", "));
const nums = (keys: string[]) => Prisma.join(keys.map((k) => Prisma.sql`${textNum(k)} AS ${Prisma.raw(`"${k}"`)}`));
const days = (keys: string[]) => Prisma.join(keys.map((k) => Prisma.sql`${textDay(k)} AS ${Prisma.raw(`"${k}"`)}`));

/** Too little to act on: laser-tender's short-close rule (app/sales-contract/page.tsx:83-93), under 0.5 and under 2% of the line's quantity. */
const waits = (qty: string, of: string) => `coalesce(${qty}, 0) >= least(0.5, 0.02 * ${of}) AND coalesce(${qty}, 0) > 0`;
/** Goods invoiced without a DI (the report has such lines) wait for none. */
const diWaits = (toIssue: string, diLessInvoice: string, of: string) => waits(`(${toIssue} + least(coalesce(${diLessInvoice}, 0), 0))`, of);
const steps = (list: [string, string][]) => `array_remove(ARRAY[${list.map(([word, test]) => `CASE WHEN ${test} THEN '${word}' END`).join(", ")}]::text[], NULL)`;
export const STEPS = { book: "Contract booking pending", mc: "MC to issue", make: "To produce", offer: "To offer for inspection", inspect: "Inspection pending", di: "DI to issue", dispatch: "To dispatch", done: "Completed", closed: "Closed", cancelled: "Cancelled", old: "Not in the latest report" } as const;

/** Columns the earlier copy ("SalesContract") does not have. */
const SC_ONLY = ["pvTerms", "pvDays", "customerCode", "brokerName", "costProject", "packingSpecs"];
const SC_WORDS = ["contractNumber", "quotationNumber", "customerName", "partyOrderNo", "itemCode", "itemName", "priceBasis", "closedFlag", "itemScheduleName", "ourStaffName", "accountClass", ...SC_ONLY];
const SC_NUMS = ["contractQty", "netContractQty", "rate", "mfgClrnQty", "balanceContractQty", "pendingOfferAgainstMC", "pendingDIAgainstInspection", "pendingDIAgainstContract", "balanceDispatchQty", "cancelledQty", "invoiceQty"];
const SC_DAYS = ["contractDate", "partyOrderDate", "deliveryDate"];
const SC = tab("SC REPORT", { contractNumber: "Contract Number", quotationNumber: "Quotation Number", contractDate: "Contract Date", customerName: "Customer Name", partyOrderNo: "Party Order No",
  partyOrderDate: "Party Order Date", itemCode: "Item Code", itemName: "Item Name", priceBasis: "Price Basis", deliveryDate: "Order Valid Upto", contractQty: "Contract Qty", netContractQty: "Net Contract Qty",
  rate: "Rate", mfgClrnQty: "Mfg Clrn Qty", balanceContractQty: "Balance Contract Qty", pendingOfferAgainstMC: "Pending Offer Against MC", pendingDIAgainstInspection: "Pending DI Against Inspection",
  pendingDIAgainstContract: "Pending DI Against Contract", balanceDispatchQty: "Balance Dispatch Qty(Contract)", cancelledQty: "Cancelled Qty", invoiceQty: "Invoice Qty", closedFlag: "Closed Flag",
  itemScheduleName: "Item Schedule Name", ourStaffName: "Our Staff Name", accountClass: "Account Class", basicValue: "Basic Value", pvTerms: "PV Terms",
  pvDays: "PV Days", customerCode: "Customer Code", brokerName: "Broker Name", costProject: "Cost/Project", packingSpecs: "Packing Specks" });

const MC_NUMS = ["mcQty", "prodOrderQty", "producedQty", "offerQty", "inspQty", "balanceInsp", "diQty", "balanceDi", "invoiceQty", "balanceDispatch", "stock", "tolerance", "asOnStock", "contractQty", "rate"];
const MC = tab("MC REPORT", { mcNo: "Manufacturing Clearance No", mcDate: "Manufacturing Clearance Date", contractNo: "Contract No", customerName: "Customer Name", partyRefNo: "Party Ref No", prodOrders: "Production Order No",
  itemCode: "Item Code", itemName: "Item Name", itemSchedule: "Item schedule", project: "Project", offerNos: "OFFER NUMBER", offerDates: "OFFER DATE", proposedDates: "INSPECTION PROPOSED Date", diNos: "DI NO", diDates: "DI DATE",
  mcQty: "Manufacturing clearance Qty", prodOrderQty: "Production Orde Qty", producedQty: "Production Qty", offerQty: "Offer Qty", inspQty: "Insp Qty", balanceInsp: "Balance Insp Against Offer", diQty: "DI Qty",
  balanceDi: "Balance DI Qty", invoiceQty: "Invoice Qty", balanceDispatch: "Balance Dispatch Qty(Against MC)", stock: "Balance Stock(Against MC)", tolerance: "Tolerance Qty",
  asOnStock: "AS On Stock", contractQty: "contract Qty", rate: "Rate", orderPlan: "Order Plan", packingLength: "Packing Length", outerColour: "Outter Color", packingTolerance: "Packing Tolerance" });

const IC_NUMS = ["offerQty", "cancelQty", "balanceOffer", "rejectQty", "inspQty", "diQty", "diCancelled", "balanceDi", "packedQty", "invoiceQty", "diBalance"];
const IC = tab("IC REPORT", { offerNo: "Insp Offer No", offerDate: "Insp Offer Date", customerName: "Customer Name", itemCode: "Item Code", itemName: "Item Name", contractNo: "Contract No", partyPoNo: "Party Po No", partyPoDate: "Party PO Date",
  mcNo: "Sales Order No", inspNo: "Insp Entry No", inspDate: "Insp Entry Date", diNo: "DI No", diDate: "DI Date", proposedDate: "Inpection Proposed Date", offerQty: "Insp Offer Qty", cancelQty: "Cancel Offer Qty",
  balanceOffer: "Balance Offer Qty", rejectQty: "Reject Qty", inspQty: "Insp Entry Qty", diQty: "DI Qty", diCancelled: "DI Cancelled Qty", balanceDi: "Balance to DI qty", packedQty: "Packing Qty", invoiceQty: "Invoice Qty", diBalance: "DI Balance Qty" });

const ALL_SC = [...SC_WORDS, ...SC_DAYS, ...SC_NUMS];
const list = (keys: string[]) => Prisma.raw(keys.map((k) => `"${k}"`).join(", "));
const TONES = { [STEPS.done]: "good", [STEPS.closed]: "neutral", [STEPS.old]: "neutral" } as const;

// vaPct (user, 23-Dec-26): "T VA %" of the Power BI Master Data sheet (flow_contract_plans, open lines only) = sale rate incl. PV over today's RM cost, not a full
// margin. Costing: only for those given the Costing columns (COSTING_COLUMNS, lib/access/own-dockets.ts).
/** An order not booked yet (lib/tender/booking.ts) as a line of Sales contract: the columns it fills. */
const BOOKING: Record<string, string> = { quotationNumber: "quotation", customerName: "party", ourStaffName: "holder" };
/** The i button of each Sales contract tile (user, 23-Dec-26). */
const TILE_INFO: Record<string, string> = {
  [STEPS.book]: "Enquiries whose Status says the order has come to us, but no contract number is filled yet and ERP has no contract for the quotation. Tashmita and Akash are reminded on WhatsApp once a day to book them.",
  [STEPS.mc]: "Items where some of the ordered quantity has no Manufacturing Clearance (MC) yet, so production is not cleared to start on it.",
  [STEPS.offer]: "Items with an MC where some quantity has not yet been offered to the client for inspection.",
  [STEPS.inspect]: "Items offered for inspection where the client has not yet inspected some of the quantity.",
  [STEPS.di]: "Items inspected but still waiting for the client's Dispatch Instruction (DI) for some of the quantity.",
  [STEPS.dispatch]: "Items with a DI where some quantity has not yet been dispatched and invoiced.",
  [STEPS.done]: "Items with nothing left waiting at any step. Contracts marked \"Closed Permanently\" in the ERP are not counted here.",
};
export const CONTRACT_TABLES = {
  "tq-sales-contract": table({
    name: "tq-sales-contract",
    title: "Sales contract",
    // The report's lines, and the lines only the earlier copy has ("SalesContract", laser-tender, Aug-26): kept, said to be old, never given a step.
    source: () => Prisma.sql`(
      WITH sc AS MATERIALIZED (SELECT 'S' || "rowNo" AS id, ${words(SC_WORDS)}, ${days(SC_DAYS)}, ${nums([...SC_NUMS, "basicValue"])}, false AS old FROM ${SC} s),
      al AS (SELECT * FROM sc UNION ALL
             SELECT id, ${words(SC_WORDS.filter((k) => !SC_ONLY.includes(k)))}, ${Prisma.raw(SC_ONLY.map((k) => `NULL AS "${k}"`).join(", "))}, ${days(SC_DAYS)}, ${nums([...SC_NUMS, "basicValue"])}, true FROM "SalesContract" o
              WHERE NOT EXISTS (SELECT 1 FROM sc WHERE sc."contractNumber" = o."contractNumber" AND sc."itemCode" = o."itemCode")),
      mc AS (SELECT "contractNo", "itemCode", string_agg("mcNo", ', ' ORDER BY "mcNo") AS "mcNos", string_agg(nullif("prodOrders", '0'), ', ' ORDER BY "mcNo") AS "prodOrders", sum(${textNum("producedQty")}) AS "producedQty" FROM ${MC} m GROUP BY 1, 2),
      ic AS (SELECT "contractNo", "itemCode", count(DISTINCT "offerNo")::int AS "offers", max(${textDay("offerDate")}) AS "lastOffer", max(${textDay("inspDate")}) AS "lastInspection", sum(${textNum("rejectQty")}) AS "rejectedQty" FROM ${IC} i GROUP BY 1, 2),
      x AS (SELECT al.*, "mcNos", "prodOrders", round("producedQty"::numeric, 3)::float8 AS "producedQty", "offers", "lastOffer", "lastInspection", round("rejectedQty"::numeric, 3)::float8 AS "rejectedQty",
                   round(("pendingDIAgainstContract" - "balanceContractQty" - "pendingOfferAgainstMC" + "pendingDIAgainstInspection")::numeric, 3)::float8 AS "pendingInspection", -"pendingDIAgainstInspection" AS "diToIssue", v.today_va_pct AS "vaPct",
                   round(("balanceDispatchQty" - "pendingDIAgainstContract")::numeric, 3)::float8 AS "pendingDispatch"
              FROM al LEFT JOIN mc ON mc."contractNo" = al."contractNumber" AND mc."itemCode" = al."itemCode" LEFT JOIN ic ON ic."contractNo" = al."contractNumber" AND ic."itemCode" = al."itemCode"
                   LEFT JOIN flow_contract_plans v ON v.contract_no = al."contractNumber" AND v.item_code = al."itemCode" AND v.gone_at IS NULL),
      y AS (SELECT x.*, ${Prisma.raw(steps([[STEPS.mc, waits('"balanceContractQty"', '"contractQty"')], [STEPS.offer, waits('"pendingOfferAgainstMC"', '"contractQty"')], [STEPS.inspect, waits('"pendingInspection"', '"contractQty"')],
        [STEPS.di, diWaits('"diToIssue"', '"pendingDispatch"', '"contractQty"')], [STEPS.dispatch, waits('"pendingDispatch"', '"contractQty"')]]))} AS pending FROM x),
      z AS (SELECT y.*, CASE WHEN old THEN ARRAY['${Prisma.raw(STEPS.old)}'] WHEN "closedFlag" = 'Closed Permanently' THEN ARRAY['${Prisma.raw(STEPS.closed)}'] WHEN pending = '{}' THEN ARRAY['${Prisma.raw(STEPS.done)}'] ELSE pending END AS "waitingArr" FROM y)
      SELECT id, ${list(ALL_SC)}, array_to_string("waitingArr", ', ') AS "waiting", "waitingArr", "mcNos", "prodOrders", "producedQty", "offers", "lastOffer", "lastInspection", "rejectedQty", "pendingInspection", "diToIssue", "pendingDispatch", "vaPct",
             CASE WHEN "balanceDispatchQty" < 0.5 AND "balanceDispatchQty" < 0.02 * "contractQty" THEN 'TO BE SHORT CLOSED' ELSE round((100 * "balanceDispatchQty" / nullif("contractQty", 0))::numeric, 1) || '%' END AS "percentBalContractQty",
             round(("basicValue" / 1e7)::numeric, 4)::float8 AS "basicValue", NULL AS "docket", NULL AS "enquiryStatus"
      FROM z
      UNION ALL
      SELECT 'B' || docket, ${Prisma.join(ALL_SC.map((k) => Prisma.raw(BOOKING[k] ?? "NULL")))}, '${Prisma.raw(STEPS.book)}', ARRAY['${Prisma.raw(STEPS.book)}'], ${Prisma.raw(Array(13).fill("NULL").join(", "))}, docket, status
        FROM (${Prisma.raw(BOOKING_SQL)}) b) t`,
    columns: [
      { key: "id", label: "id", kind: "text", hidden: true },
      text("contractNumber", "Contract No", { copy: true }), dayCol("contractDate", "Contract Date"), text("customerName", "Customer Name", { copy: true }), text("itemName", "Item Name", { wrap: true, width: 280 }),
      text("waiting", "Waiting at", { array: true, wrap: true, width: 220, tones: TONES }),
      num("contractQty", "Contract Qty"), num("rate", "Rate"), num("basicValue", "Basic Value (Cr.)"), num("vaPct", "VA % (on today's RM cost)"), num("cancelledQty", "Cancelled Qty"), num("netContractQty", "Net Contract Qty"), num("mfgClrnQty", "Mfg Clrn Qty"), num("producedQty", "Produced Qty"), num("invoiceQty", "Invoice Qty"),
      num("balanceContractQty", "MC to issue"), num("pendingOfferAgainstMC", "To offer"), num("pendingInspection", "To inspect"), num("diToIssue", "DI to issue"), num("pendingDispatch", "To dispatch"),
      num("pendingDIAgainstContract", "Pending DI against contract"), num("balanceDispatchQty", "Balance Dispatch Qty"), text("percentBalContractQty", "% balance to dispatch"),
      text("mcNos", "MC No.", { wrap: true, width: 220 }), text("prodOrders", "Production orders", { wrap: true, width: 220 }), { key: "offers", label: "Inspection offers", kind: "number", format: "int" }, dayCol("lastOffer", "Last offer date"), dayCol("lastInspection", "Last inspection date"), num("rejectedQty", "Rejected Qty"),
      text("quotationNumber", "Quotation Number", { copy: true }), text("partyOrderNo", "Party Order No"), dayCol("partyOrderDate", "Party Order Date"), dayCol("deliveryDate", "Order valid up to"), text("itemCode", "Item Code", { copy: true }),
      text("priceBasis", "Price Basis"), text("pvTerms", "PV Terms"), text("pvDays", "PV Days"), text("closedFlag", "Closed Flag"), text("itemScheduleName", "Item Schedule Name"), text("ourStaffName", "Our Staff Name"), text("accountClass", "Account Class"),
      text("customerCode", "Customer Code"), text("brokerName", "Broker Name"), text("costProject", "Cost/Project"), text("packingSpecs", "Packing Specs"),
      text("docket", "Enquiry (booking pending)", { copy: true }), text("enquiryStatus", "Enquiry status", { wrap: true, width: 280 }),
    ],
    defaultOrder: Prisma.sql`"contractDate" DESC NULLS LAST`,
    defaultSort: { key: "contractDate", dir: "desc" },
    tiebreak: Prisma.sql`"id" ASC`,
    stats: [
      { label: STEPS.book, info: TILE_INFO[STEPS.book], sql: Prisma.raw(`count(*) FILTER (WHERE '${STEPS.book}' = ANY("waitingArr"))`), filter: { key: "waiting", values: [STEPS.book] } },
      { label: "Contract lines", sql: Prisma.sql`count("contractNumber")`, info: "All items ordered across all contracts, including older ones no longer in the latest ERP report. A contract for 6 different items is 6 lines. An item can be waiting at more than one step, so the other tiles do not add up to this number.", filter: { key: "waiting", values: [] } },
      ...[STEPS.mc, STEPS.offer, STEPS.inspect, STEPS.di, STEPS.dispatch, STEPS.done].map((w) => ({ label: w, info: TILE_INFO[w], sql: Prisma.raw(`count(*) FILTER (WHERE '${w}' = ANY("waitingArr"))`), filter: { key: "waiting", values: [w] } })),
    ],
  }),
  "tq-mc-report": table({
    name: "tq-mc-report",
    title: "Manufacturing clearance",
    source: () => Prisma.sql`(
      WITH m AS (SELECT "rowNo", ${words(["mcNo", "contractNo", "customerName", "partyRefNo", "prodOrders", "itemCode", "itemName", "itemSchedule", "project", "offerNos", "offerDates", "proposedDates", "diNos", "diDates", "orderPlan", "packingLength", "outerColour", "packingTolerance"])}, ${days(["mcDate"])}, ${nums(MC_NUMS)} FROM ${MC} r),
      p AS (SELECT m.*, ${Prisma.raw(steps([[STEPS.make, waits('"mcQty" - coalesce("producedQty", 0)', '"mcQty"')], [STEPS.offer, waits('"mcQty" - coalesce("offerQty", 0)', '"mcQty"')], [STEPS.inspect, waits('"balanceInsp"', '"mcQty"')],
        [STEPS.di, diWaits('"balanceDi"', '"diQty" - coalesce("invoiceQty", 0)', '"mcQty"')], [STEPS.dispatch, waits('"diQty" - coalesce("invoiceQty", 0)', '"mcQty"')]]))} AS pending FROM m)
      SELECT p.*, CASE WHEN pending = '{}' THEN ARRAY['${Prisma.raw(STEPS.done)}'] ELSE pending END AS "waitingArr", array_to_string(CASE WHEN pending = '{}' THEN ARRAY['${Prisma.raw(STEPS.done)}'] ELSE pending END, ', ') AS "waiting" FROM p) t`,
    columns: [
      { key: "rowNo", label: "rowNo", kind: "number", hidden: true },
      text("mcNo", "MC No.", { copy: true }), dayCol("mcDate", "MC date"), text("contractNo", "Contract No", { copy: true }), text("customerName", "Customer Name", { copy: true }), text("itemName", "Item Name", { wrap: true, width: 280 }),
      text("waiting", "Waiting at", { array: true, wrap: true, width: 220, tones: TONES }),
      num("mcQty", "MC Qty"), num("prodOrderQty", "Production order Qty"), num("producedQty", "Produced Qty"), num("offerQty", "Offered Qty"), num("inspQty", "Inspected Qty"), num("balanceInsp", "To inspect"), num("diQty", "DI Qty"), num("balanceDi", "DI to issue"),
      num("invoiceQty", "Invoice Qty"), num("balanceDispatch", "Balance Dispatch Qty"), num("stock", "Balance stock of this MC"), num("asOnStock", "As on stock"), num("tolerance", "Tolerance Qty"), num("contractQty", "Contract Qty"), num("rate", "Rate"),
      text("prodOrders", "Production orders", { wrap: true, width: 220 }), text("offerNos", "Offer No.", { wrap: true, width: 200 }), text("offerDates", "Offer date", { wrap: true, width: 180 }), text("proposedDates", "Inspection proposed date", { wrap: true, width: 180 }),
      text("diNos", "DI No.", { wrap: true, width: 200 }), text("diDates", "DI date", { wrap: true, width: 180 }), text("partyRefNo", "Party Ref No"), text("itemCode", "Item Code", { copy: true }), text("itemSchedule", "Item Schedule"), text("project", "Project"),
      text("orderPlan", "Order Plan"), text("packingLength", "Packing Length"), text("outerColour", "Outer Colour"), text("packingTolerance", "Packing Tolerance"),
    ],
    defaultOrder: Prisma.sql`"mcDate" DESC NULLS LAST`,
    defaultSort: { key: "mcDate", dir: "desc" },
    tiebreak: Prisma.sql`"rowNo" ASC`,
    stats: [
      { label: "MC lines", sql: Prisma.sql`count(*)`, filter: { key: "waiting", values: [] } },
      ...[STEPS.make, STEPS.offer, STEPS.inspect, STEPS.di, STEPS.dispatch, STEPS.done].map((w) => ({ label: w, sql: Prisma.raw(`count(*) FILTER (WHERE '${w}' = ANY("waitingArr"))`), filter: { key: "waiting", values: [w] } })),
    ],
  }),
  "tq-inspection-offers": table({
    name: "tq-inspection-offers",
    title: "Inspection offers",
    source: () => Prisma.sql`(
      WITH i AS (SELECT "rowNo", ${words(["offerNo", "customerName", "itemCode", "itemName", "contractNo", "partyPoNo", "mcNo", "inspNo", "diNo"])}, ${days(["offerDate", "partyPoDate", "inspDate", "proposedDate"])},
                        nullif("diDate", '0') AS "diDate", ${nums(IC_NUMS)} FROM ${IC} r)
      SELECT i.*, CASE WHEN "cancelQty" > 0 AND "cancelQty" >= "offerQty" AND coalesce("inspQty", 0) = 0 THEN '${Prisma.raw(STEPS.cancelled)}' WHEN ${Prisma.raw(waits('"balanceOffer"', '"offerQty"'))} THEN '${Prisma.raw(STEPS.inspect)}'
                       WHEN ${Prisma.raw(waits('"balanceDi"', '"offerQty"'))} THEN '${Prisma.raw(STEPS.di)}' WHEN ${Prisma.raw(waits('"diBalance"', '"offerQty"'))} THEN '${Prisma.raw(STEPS.dispatch)}' ELSE '${Prisma.raw(STEPS.done)}' END AS "status" FROM i) t`,
    columns: [
      { key: "rowNo", label: "rowNo", kind: "number", hidden: true },
      text("offerNo", "Offer No.", { copy: true }), dayCol("offerDate", "Offer date"), text("contractNo", "Contract No", { copy: true }), text("mcNo", "MC No.", { copy: true }), text("customerName", "Customer Name", { copy: true }), text("itemName", "Item Name", { wrap: true, width: 280 }),
      text("status", "Status", { tones: { [STEPS.done]: "good", [STEPS.cancelled]: "neutral", [STEPS.inspect]: "warning", [STEPS.di]: "accent", [STEPS.dispatch]: "accent" } }),
      num("offerQty", "Offered Qty"), num("cancelQty", "Cancelled offer Qty"), num("balanceOffer", "To inspect"), num("rejectQty", "Rejected Qty"), num("inspQty", "Inspected Qty"), num("diQty", "DI Qty"), num("diCancelled", "DI cancelled Qty"),
      num("balanceDi", "DI to issue"), num("packedQty", "Packed Qty"), num("invoiceQty", "Invoice Qty"), num("diBalance", "To dispatch"),
      dayCol("proposedDate", "Inspection proposed date"), text("inspNo", "Inspection No."), dayCol("inspDate", "Inspection date"), text("diNo", "DI No.", { wrap: true, width: 200 }), text("diDate", "DI date"),
      text("partyPoNo", "Party PO No"), dayCol("partyPoDate", "Party PO date"), text("itemCode", "Item Code", { copy: true }),
    ],
    defaultOrder: Prisma.sql`"offerDate" DESC NULLS LAST`,
    defaultSort: { key: "offerDate", dir: "desc" },
    tiebreak: Prisma.sql`"rowNo" DESC`,
    stats: [
      { label: "Offer lines", sql: Prisma.sql`count(*)`, filter: { key: "status", values: [] } },
      ...[STEPS.inspect, STEPS.di, STEPS.dispatch, STEPS.done, STEPS.cancelled].map((w) => ({ label: w, sql: Prisma.raw(`count(*) FILTER (WHERE "status" = '${w}')`), filter: { key: "status", values: [w] } })),
    ],
  }),
} satisfies Record<string, SqlTableDef>;
