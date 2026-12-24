// Drum purchase tables (docs/club-and-run-drum-purchase-developer-guide.md, phases 1–2). Signed-in readers only.
// `scope.machine` is the plant upper-cased ("KGP" / "DHULAGORI").
import type { ColumnDef, RowsTableDef, TableScope } from "./defs.ts";
import type { PageSize, Row } from "./shared.ts";
import type { BoardKind } from "../drum-purchase/data.ts";
import type { DpPlant } from "../drum-purchase/settings.ts";

const plantOf = (s: TableScope): DpPlant => (s.machine.toLowerCase() === "dhulagori" ? "dhulagori" : "kgp");
const def = (name: string, title: string, columns: ColumnDef[], defaultSort: RowsTableDef["defaultSort"], rows: (s: TableScope) => Promise<Row[]>, defaultSize: PageSize = 25): RowsTableDef => ({ name, title, columns, defaultSort, defaultSize, roles: [], rows });
const r1 = (n: number | null) => (n === null ? null : Math.round(n * 100) / 100);
const STATUS = { tones: { "Short – late": "critical", "Short – order today": "critical", Short: "warning", "Stock unknown": "warning", "Above plan": "neutral", Covered: "good" } } as const;

const STAGE = { "Awaiting approval": "warning", "To order": "critical", "Part ordered": "warning", Ordered: "accent", "PO raised": "accent", "Part received": "accent", Closed: "good", Cancelled: "neutral" } as const;

/** The requirement of a material other than flanges: the board's columns, per item (drums still to make × per drum in the drum BOM). */
const boardTable = (name: string, title: string, kind: BoardKind) =>
  def(
    name,
    title,
    [
      { key: "item", label: "Item", kind: "text" },
      { key: "status", label: "Status", kind: "text", ...STATUS },
      { key: "need", label: "Need", kind: "number", format: "plain" },
      { key: "unit", label: "Unit", kind: "text" },
      { key: "stock", label: "Stock here (ERP)", kind: "number", format: "plain" },
      { key: "otherStock", label: "Other plant (ERP)", kind: "number", format: "plain" },
      { key: "transferIn", label: "Transfer in", kind: "number", format: "plain" },
      { key: "toBuy", label: "To buy", kind: "number", format: "plain" },
      { key: "open", label: "Open requisitions", kind: "number", format: "plain" },
      { key: "purchase", label: "Still to arrange", kind: "number", format: "plain" },
      { key: "awaiting", label: "System indent awaiting approval", kind: "number", format: "plain" },
      { key: "spare", label: "Above need", kind: "number", format: "plain" },
      { key: "readyBy", label: "First drum ready by", kind: "day" },
      { key: "needBy", label: "Needed by", kind: "day" },
      { key: "leadDays", label: "Delivery days", kind: "number", format: "int" },
      { key: "orderBy", label: "Order by", kind: "day" },
      { key: "orders", label: "Orders", kind: "text" },
      { key: "code", label: "Item code", kind: "text" },
    ],
    null, // late first, as the board ranks them
    async (s) => {
      const { loadBoard } = await import("../drum-purchase/data.ts");
      return (await loadBoard(plantOf(s), undefined, undefined, kind)).rows.map((r) => ({
        item: r.name, status: r.status, need: r1(r.need), unit: r.unit, stock: r1(r.stock), otherStock: r1(r.otherStock), transferIn: r1(r.transferIn), toBuy: r1(r.toBuy), open: r1(r.open), purchase: r1(r.purchase), awaiting: r.awaiting || null,
        spare: r1(r.spare), readyBy: r.readyBy, needBy: r.needBy, leadDays: r.leadDays, orderBy: r.orderBy, orders: r.refs, code: r.code,
      }));
    },
  );

/** One order line per row (Order tracker): the three tabs show the same columns, each its own statuses. */
const orderLines = (name: string, title: string, statuses: string[]) =>
  def(
    name,
    title,
    [
      { key: "orderNo", label: "Order no.", kind: "text" },
      { key: "status", label: "Status", kind: "text", tones: { "PO awaited": "warning", Open: "accent", Received: "good", Cancelled: "neutral" } },
      { key: "orderedOn", label: "Ordered on", kind: "day" },
      { key: "vendor", label: "Vendor", kind: "text" },
      { key: "plant", label: "Plant", kind: "text" },
      { key: "item", label: "Item", kind: "text" },
      { key: "reqNos", label: "Req. nos", kind: "text" },
      { key: "ordered", label: "Ordered", kind: "number", format: "plain" },
      { key: "rate", label: "Rate", kind: "number", format: "plain" },
      { key: "value", label: "Value (Rs)", kind: "number", format: "int" },
      { key: "poNo", label: "PO no.", kind: "text", copy: true },
      { key: "promised", label: "Promised", kind: "day" },
      { key: "received", label: "Received", kind: "number", format: "plain" }, // ERP GRNs + arrivals typed in that no GRN covers yet
      { key: "balance", label: "Balance", kind: "number", format: "plain" },
      { key: "daysLate", label: "Days late", kind: "number", format: "int" },
      { key: "remark", label: "Remark", kind: "text", editText: "multiline", wrap: true, width: 360 },
      { key: "erp", label: "ERP check", kind: "text", tones: { Found: "good", "Quantity differs": "warning", "Item not on this PO": "warning", "Not in ERP copy yet": "neutral" } },
      { key: "itemCode", label: "Item code", kind: "text" },
      { key: "id", label: "id", kind: "text", hidden: true }, // the line's id (the row's key); the remark and the row's actions are its order's
      { key: "orderId", label: "order", kind: "number", format: "plain", hidden: true },
    ],
    null, // newest order first
    async () => {
      const { loadOrderLines } = await import("../drum-purchase/orders-load.ts");
      const { PLANT_NAME } = await import("../drum-purchase/settings.ts");
      return (await loadOrderLines())
        .filter((l) => statuses.includes(l.status))
        .sort((a, b) => b.orderId - a.orderId || a.lineId - b.lineId)
        .map((l) => ({
          orderNo: l.orderNo, status: l.status, orderedOn: l.orderedOn, vendor: l.vendor, plant: PLANT_NAME[l.plant], item: l.item, reqNos: l.reqNos.join(", "), ordered: l.ordered, rate: l.rate, value: l.value, poNo: l.poNo, promised: l.promised, received: l.received, balance: l.balance,
          daysLate: l.daysLate, remark: l.status === "Cancelled" && l.cancelReason ? `Cancelled: ${l.cancelReason}${l.remark ? `\n${l.remark}` : ""}` : l.remark, erp: l.erp, itemCode: l.itemCode, id: String(l.lineId), orderId: l.orderId,
        }));
    },
    50,
  );

export const DRUM_TABLES = {
  "dp-board": def(
    "dp-board",
    "Flange requirement",
    [
      { key: "flange", label: "Flange", kind: "text" },
      { key: "status", label: "Status", kind: "text", ...STATUS },
      { key: "need", label: "Need (flanges)", kind: "number", format: "int" },
      { key: "stock", label: "Stock here (ERP)", kind: "number", format: "plain" },
      { key: "sheetStock", label: "Drum Stock sheet", kind: "number", format: "plain" },
      { key: "otherStock", label: "Other plant (ERP)", kind: "number", format: "plain" },
      { key: "transferIn", label: "Transfer in", kind: "number", format: "int" },
      { key: "toBuy", label: "To buy", kind: "number", format: "int" },
      { key: "open", label: "Open requisitions", kind: "number", format: "plain" },
      { key: "purchase", label: "Still to arrange", kind: "number", format: "int" },
      { key: "awaiting", label: "System indent awaiting approval", kind: "number", format: "int" },
      { key: "spare", label: "Above need", kind: "number", format: "plain" },
      { key: "readyBy", label: "First drum ready by", kind: "day" },
      { key: "needBy", label: "Flanges needed by", kind: "day" },
      { key: "leadDays", label: "Delivery days", kind: "number", format: "int" },
      { key: "orderBy", label: "Order by", kind: "day" },
      { key: "orders", label: "Orders", kind: "text" },
      { key: "code", label: "Item code", kind: "text" },
    ],
    null, // late first, as the board ranks them
    async (s) => {
      const { loadBoard } = await import("../drum-purchase/data.ts");
      return (await loadBoard(plantOf(s))).rows.map((r) => ({
        flange: r.name, status: r.status, need: r.need, stock: r1(r.stock), sheetStock: r.sheetStock, otherStock: r1(r.otherStock), transferIn: r.transferIn, toBuy: r.toBuy, open: r1(r.open), purchase: r.purchase, awaiting: r.awaiting || null,
        spare: r1(r.spare), readyBy: r.readyBy, needBy: r.needBy, leadDays: r.leadDays, orderBy: r.orderBy, orders: r.refs, code: r.code,
      }));
    },
  ),
  "dp-inner": boardTable("dp-inner", "Inner legging requirement", "inner"),
  "dp-rods": boardTable("dp-rods", "Tie rod and plate requirement", "rods"),
  // Outer leggings follow the dispatch side of an order, not drum assembly (lib/drum-purchase/outer.ts). Both plants: a contract line carries no plant.
  "dp-outer": def(
    "dp-outer",
    "Outer legging requirement",
    [
      { key: "status", label: "Status", kind: "text", tones: { "To arrange": "critical", Covered: "good", "On hold – client": "neutral", "Provisional (no DI)": "warning", "Not decided": "neutral" } },
      { key: "key", label: "Contract + item", kind: "text" },
      { key: "party", label: "Party", kind: "text" },
      { key: "item", label: "Item", kind: "text" },
      { key: "drum", label: "Drum", kind: "text" },
      { key: "flag", label: "Outer legging", kind: "text", tones: { "Not decided": "warning" } }, // blank in the sheet = not decided, never "not required"
      { key: "toDispatch", label: "Still to dispatch", kind: "number", format: "plain" },
      { key: "diInHand", label: "DI in hand, not billed", kind: "number", format: "plain" },
      { key: "unit", label: "Unit", kind: "text" },
      { key: "drums", label: "Drums", kind: "number", format: "int" },
      { key: "cftPerDrum", label: "CFT per drum", kind: "number", format: "plain" },
      { key: "cft", label: "CFT needed", kind: "number", format: "plain" },
      { key: "inspection", label: "Inspection proposed", kind: "day" },
      { key: "diDate", label: "DI date", kind: "day" },
      { key: "needBy", label: "Needed by", kind: "day" },
      { key: "drumCode", label: "Drum code", kind: "text" },
    ],
    null, // DI in hand first, then by inspection date
    async () => (await (await import("../drum-purchase/outer.ts")).loadOuter()).map((r) => ({ ...r, diInHand: r.diInHand || null })),
    50,
  ),
  "dp-missing": def(
    "dp-missing",
    "Wrong BOM",
    [
      { key: "drumSize", label: "Drum", kind: "text" },
      { key: "drumCode", label: "Drum code", kind: "text" },
      { key: "drums", label: "Drums to make", kind: "number", format: "int" },
      { key: "readyBy", label: "Ready by", kind: "day" },
      { key: "orders", label: "Order", kind: "text" },
      { key: "who", label: "Status", kind: "text" },
    ],
    { key: "readyBy", dir: "asc" },
    async (s) => {
      const { loadBoard } = await import("../drum-purchase/data.ts");
      return (await loadBoard(plantOf(s))).missing.map((m) => ({ drumSize: m.drumSize, drumCode: m.drumCode ?? "–", drums: m.drums, readyBy: m.readyBy, orders: m.orders, who: m.who }));
    },
    10,
  ),
  "dp-requisitions": def(
    "dp-requisitions",
    "Requisitions",
    [
      { key: "reqNo", label: "Req. no", kind: "number", format: "plain" },
      { key: "date", label: "Date", kind: "day" },
      { key: "requester", label: "Requested by", kind: "text" },
      { key: "item", label: "Item", kind: "text" },
      { key: "itemCode", label: "Item code", kind: "text" },
      { key: "mcNo", label: "MC no", kind: "text" },
      { key: "qty", label: "Qty", kind: "number", format: "plain" },
      { key: "needBy", label: "Needed by", kind: "day" },
      { key: "stage", label: "Stage", kind: "text", tones: STAGE },
      { key: "ordered", label: "Ordered", kind: "number", format: "plain" },
      { key: "poNo", label: "PO no.", kind: "text" },
      { key: "received", label: "Received", kind: "number", format: "plain" }, // the sheet's delivered figure + the receipts of its orders
      { key: "balance", label: "Balance", kind: "number", format: "plain" },
      { key: "status", label: "Sheet status", kind: "text", tones: { PENDING: "warning", CLOSED: "good", "(blank)": "neutral" } },
      { key: "approval", label: "Approval", kind: "text", tones: { APPROVED: "good", CANCELLED: "critical", "Not approved": "warning" } },
      { key: "check", label: "Against plan", kind: "text", tones: { "Plan-backed": "good", "Plan (system indent)": "good", Extra: "warning", "No card need": "neutral", "Item not matched": "neutral" } },
      { key: "approvedBy", label: "Approved by", kind: "text" },
      { key: "reason", label: "Reason (extra)", kind: "text" },
      { key: "remarks", label: "Remarks", kind: "text" },
      { key: "note", label: "Import note", kind: "text" },
      { key: "source", label: "Source", kind: "text" },
      { key: "sheetNo", label: "Sheet no.", kind: "text" }, // the sheet's own number when the app had to give another one
    ],
    { key: "reqNo", dir: "desc" },
    async (s) => {
      const { requisitionRows } = await import("../drum-purchase/data.ts");
      return requisitionRows(plantOf(s));
    },
  ),
  // Every requisition that waits for approval: the system's indents and the ones raised by hand (guide of 23-Dec-26).
  "dp-approvals": def(
    "dp-approvals",
    "Awaiting approval",
    [
      { key: "reqNo", label: "Req. no", kind: "number", format: "plain" },
      { key: "date", label: "Raised", kind: "day" },
      { key: "requester", label: "Requested by", kind: "text" },
      { key: "item", label: "Item", kind: "text" },
      { key: "itemCode", label: "Item code", kind: "text" },
      { key: "qty", label: "Qty", kind: "number", format: "plain" },
      { key: "needBy", label: "Needed by", kind: "day" },
      { key: "check", label: "Against plan", kind: "text", tones: { "Plan-backed": "good", "Plan (system indent)": "good", Extra: "warning", "No card need": "neutral", "Item not matched": "neutral" } },
      { key: "reason", label: "Reason", kind: "text", wrap: true, width: 280 },
      { key: "remarks", label: "Remarks", kind: "text", wrap: true, width: 280 },
      { key: "mcNo", label: "MC no", kind: "text" },
      { key: "stage", label: "Stage", kind: "text", hidden: true },
      { key: "approval", label: "Approval", kind: "text", hidden: true },
    ],
    { key: "reqNo", dir: "asc" },
    async (s) => {
      const { requisitionRows } = await import("../drum-purchase/data.ts");
      return (await requisitionRows(plantOf(s))).filter((r) => r.stage === "Awaiting approval");
    },
    10,
  ),
  "dp-vendor-rules": def(
    "dp-vendor-rules",
    "Vendors and delivery times",
    [
      { key: "vendor", label: "Vendor", kind: "text" },
      { key: "itemGroup", label: "Item", kind: "text" },
      { key: "plant", label: "Plant", kind: "text" },
      { key: "priority", label: "Priority", kind: "number", format: "int" },
      { key: "speed", label: "Speed", kind: "text" },
      { key: "lead", label: "Delivery time", kind: "text" },
      { key: "capPerDay", label: "Capacity / day", kind: "number", format: "plain" },
      { key: "moq", label: "MOQ", kind: "text" },
      { key: "note", label: "Note", kind: "text" },
      { key: "supplierCode", label: "Supplier code", kind: "text" },
      { key: "phone", label: "Phone", kind: "text", format: "phone" },
      { key: "email", label: "Mail", kind: "text" },
      { key: "updatedBy", label: "Updated by", kind: "text" },
    ],
    null,
    async () => {
      const { dbFor } = await import("../db.ts");
      const { PLANT_NAME } = await import("../drum-purchase/settings.ts");
      const [rows, vendors] = await Promise.all([dbFor("kgp").dpVendorRule.findMany({ orderBy: [{ itemGroup: "asc" }, { plant: "asc" }, { priority: "asc" }] }), dbFor("kgp").dpVendor.findMany()]);
      const v = new Map(vendors.map((x) => [x.name, x]));
      return rows.map((r) => ({
        supplierCode: v.get(r.vendor)?.supplierCode ?? null, phone: v.get(r.vendor)?.phone ?? null, email: v.get(r.vendor)?.email ?? null,
        vendor: r.vendor, itemGroup: r.itemGroup, plant: PLANT_NAME[r.plant as DpPlant] ?? r.plant, priority: r.priority, speed: r.speed, capPerDay: r.capPerDay,
        lead: r.leadDays === null ? "default" : r.perQty ? `${r.leadDays} days per ${r.perQty}` : `${r.leadDays} days`, moq: r.moq === null ? null : `${r.moq} ${r.moqUnit ?? ""}`.trim(), note: r.note, updatedBy: r.updatedBy,
      }));
    },
  ),
  "dp-drum-bom": def(
    "dp-drum-bom",
    "Drum BOM",
    [
      { key: "drumCode", label: "Drum code", kind: "text" },
      { key: "drumName", label: "Drum", kind: "text" },
      { key: "itemCode", label: "Item code", kind: "text" },
      { key: "item", label: "Item", kind: "text" },
      { key: "kind", label: "Kind", kind: "text" },
      { key: "qtyPerDrum", label: "Per drum", kind: "number", format: "plain" },
      { key: "confirmedBy", label: "Confirmed by", kind: "text" },
    ],
    { key: "drumCode", dir: "asc" },
    async () => {
      const { dbFor } = await import("../db.ts");
      const d = dbFor("kgp");
      const [bom, items] = await Promise.all([d.dpDrumBom.findMany(), d.dpItem.findMany()]);
      const item = new Map(items.map((i) => [i.code, i]));
      return bom.map((b) => ({ drumCode: b.drumCode, drumName: b.drumName, itemCode: b.itemCode, item: item.get(b.itemCode)?.name ?? "–", kind: item.get(b.itemCode)?.kind ?? "–", qtyPerDrum: b.qtyPerDrum, confirmedBy: b.confirmedBy ?? "to confirm (Sambhu)" }));
    },
  ),
  "dp-items": def(
    "dp-items",
    "Items and ERP stock",
    [
      { key: "code", label: "Item code", kind: "text" },
      { key: "name", label: "Item", kind: "text" },
      { key: "kind", label: "Kind", kind: "text" },
      { key: "flange", label: "Flange (dia × thick C)", kind: "text" },
      { key: "kgp", label: "Kharagpur stock", kind: "number", format: "plain" },
      { key: "pp", label: "Poly Park stock", kind: "number", format: "plain" },
      { key: "unit", label: "Unit", kind: "text" },
    ],
    { key: "code", dir: "asc" },
    async () => {
      const { dbFor } = await import("../db.ts");
      const d = dbFor("kgp");
      const [items, stock] = await Promise.all([d.dpItem.findMany(), d.dpStock.findMany({ where: { source: "erp" } })]);
      const q = new Map(stock.map((s) => [`${s.plant}|${s.itemCode}`, s.qty]));
      return items.map((i) => ({ code: i.code, name: i.name, kind: i.kind, flange: i.flangeKey, kgp: r1(q.get(`kgp|${i.code}`) ?? null), pp: r1(q.get(`dhulagori|${i.code}`) ?? null), unit: i.unit }));
    },
  ),
  "dp-order-drums": def(
    "dp-order-drums",
    "Drum per contract + item",
    [
      { key: "key", label: "Contract + item", kind: "text" },
      { key: "packLength", label: "Pack length (m)", kind: "number", format: "plain" },
      { key: "drumType", label: "Drum type", kind: "text" },
      { key: "drumCode", label: "Drum code", kind: "text" },
      { key: "drumName", label: "Drum", kind: "text" },
      { key: "outerFlag", label: "Outer batten", kind: "text", tones: { "Not decided": "warning", "NOT REQUIRED": "neutral" } },
    ],
    { key: "key", dir: "desc" },
    async () => {
      const { dbFor } = await import("../db.ts");
      const rows = await dbFor("kgp").dpOrderDrum.findMany();
      // AU blank = not decided, never "not required" (guide 5B.3).
      return rows.map((r) => ({ key: r.key, packLength: r.packLength, drumType: r.drumType, drumCode: r.drumCode, drumName: r.drumName, outerFlag: r.outerFlag ?? "Not decided" }));
    },
  ),
  "dp-production": def(
    "dp-production",
    "Production entry check",
    [
      { key: "day", label: "Day", kind: "day" },
      { key: "month", label: "Month", kind: "text" },
      { key: "flange", label: "Flange", kind: "text" },
      { key: "status", label: "Status", kind: "text", tones: { Matched: "good", "Production entry missing": "critical", "Flanges not issued": "warning", "Entered at the other plant": "neutral" } },
      { key: "flangesIssued", label: "Flanges issued (PROD)", kind: "number", format: "plain" },
      { key: "perDrum", label: "Per drum", kind: "number", format: "plain" },
      { key: "byFlanges", label: "Drums by flanges", kind: "number", format: "plain" },
      { key: "drums", label: "Drums entered (PROD)", kind: "number", format: "plain" },
      { key: "withoutEntry", label: "Drums without entry", kind: "number", format: "plain" },
      { key: "drumCodes", label: "Drum codes entered", kind: "text" },
      { key: "code", label: "Flange code", kind: "text" },
    ],
    null, // latest day first
    async (s) => {
      const { loadProductionCheck } = await import("../drum-purchase/production.ts");
      return (await loadProductionCheck(plantOf(s))).rows.map((r) => ({
        day: r.day, month: r.month, flange: r.flangeName, status: r.status, flangesIssued: r.flangesIssued, perDrum: r.perDrum, byFlanges: r.byFlanges, drums: r.drums, withoutEntry: r.withoutEntry, drumCodes: r.drumCodes || "–", code: r.flange,
      }));
    },
    50,
  ),
  // PO delivery escalation (MD brief, 22-Dec-26): every drum material PO line with where it stands today
  // (lib/drum-purchase/po.ts poState). Company-wide: the purchase history gives no plant.
  "dp-po-lines": def(
    "dp-po-lines",
    "Drum material PO lines",
    [
      { key: "status", label: "Status", kind: "text", tones: { "To escalate": "critical", "Escalated, not confirmed": "warning", Overdue: "warning", Confirmed: "neutral", "Not due": "neutral", Received: "good" } },
      { key: "escalateTo", label: "Escalate to", kind: "text" },
      { key: "level", label: "Level", kind: "number", format: "int" },
      { key: "poNo", label: "PO no.", kind: "text" },
      { key: "item", label: "Item", kind: "text" },
      { key: "due", label: "Due date", kind: "day" },
      { key: "daysOverdue", label: "Days overdue", kind: "number", format: "int" },
      { key: "ordered", label: "Ordered", kind: "number", format: "plain" },
      { key: "received", label: "GRN done", kind: "number", format: "plain" },
      { key: "pending", label: "GRN pending", kind: "number", format: "plain" },
      { key: "escalatedBy", label: "Escalated by", kind: "text" },
      { key: "escalatedOn", label: "Escalated on", kind: "day" },
      { key: "notice", label: "Message", kind: "text", wrap: true, width: 320 }, // what went to that person by mail and WhatsApp
      { key: "confirmedBy", label: "Confirmed by", kind: "text" },
      { key: "confirmedOn", label: "Confirmed on", kind: "day" },
      { key: "remark", label: "Remark", kind: "text", editText: "multiline", wrap: true, width: 480 }, // a text area, typed at any stage (the page's EditSpec)
      { key: "code", label: "Item code", kind: "text" },
      { key: "id", label: "id", kind: "text", hidden: true }, // PO no.|item code: the remark's key
    ],
    null, // lines that need a step first, most days overdue first
    async () => {
      const { loadPoStates, remarkKey } = await import("../drum-purchase/po.ts");
      return (await loadPoStates()).lines.map((p) => ({
        status: p.status, escalateTo: p.to, level: p.level, poNo: p.poNo, item: p.itemName, due: p.due, daysOverdue: p.daysOverdue || null, ordered: p.ordered, received: p.received, pending: p.pending,
        escalatedBy: p.record?.escalatedBy ?? null, escalatedOn: p.record?.escalatedAt.slice(0, 10) ?? null, notice: p.record?.notice ?? null, confirmedBy: p.record?.confirmedBy ?? null, confirmedOn: p.record?.confirmedAt?.slice(0, 10) ?? null, remark: p.remark, code: p.itemCode, id: remarkKey(p),
      }));
    },
    50,
  ),
  // Purchase > Packing material > Drum (guide of 23-Dec-26): Orders to place, Order tracker, Receipts. Both plants.
  "dp-po-to-order": def(
    "dp-po-to-order",
    "Orders to place",
    [
      { key: "urgency", label: "Urgency", kind: "text", tones: { Late: "critical", "Order today": "critical", "This week": "warning", Later: "neutral", "No date": "neutral" } },
      { key: "reqNo", label: "Req. no", kind: "number", format: "plain" },
      { key: "requester", label: "Requested by", kind: "text" },
      { key: "plant", label: "Plant", kind: "text" },
      { key: "item", label: "Item", kind: "text" },
      { key: "qty", label: "Approved qty", kind: "number", format: "plain" },
      { key: "ordered", label: "Already ordered", kind: "number", format: "plain" },
      { key: "toOrder", label: "To order", kind: "number", format: "plain" },
      { key: "unit", label: "Unit", kind: "text" },
      { key: "needBy", label: "Needed by", kind: "day" },
      { key: "orderBy", label: "Order by", kind: "day" },
      { key: "vendor", label: "Suggested vendor", kind: "text" },
      { key: "vendorNote", label: "Note", kind: "text" },
      { key: "lastRate", label: "Last rate", kind: "number", format: "plain" },
      { key: "itemCode", label: "Item code", kind: "text" },
    ],
    null, // most urgent first, as the list ranks them
    async () => {
      const { loadToOrder } = await import("../drum-purchase/orders-load.ts");
      const { PLANT_NAME } = await import("../drum-purchase/settings.ts");
      return (await loadToOrder()).rows.map((r) => ({
        urgency: r.urgency, reqNo: r.reqNo, requester: r.requester, plant: PLANT_NAME[r.plant], item: r.item, qty: r.qty, ordered: r.ordered || null, toOrder: r.toOrder, unit: r.unit, needBy: r.needBy, orderBy: r.orderBy, vendor: r.vendor, vendorNote: r.vendorNote, lastRate: r.lastRate, itemCode: r.itemCode ?? "not matched",
      }));
    },
    50,
  ),
  "dp-po-awaited": orderLines("dp-po-awaited", "PO awaited", ["PO awaited"]),
  "dp-po-open": orderLines("dp-po-open", "Open orders", ["Open"]),
  "dp-po-done": orderLines("dp-po-done", "Completed", ["Received", "Cancelled"]),
  "dp-po-receipts": def(
    "dp-po-receipts",
    "Received",
    [
      { key: "arrivedOn", label: "Arrived on", kind: "day" },
      { key: "state", label: "Entry", kind: "text", tones: { "GRN matched": "good", "GRN awaited": "warning", Cancelled: "neutral" } },
      { key: "vendor", label: "Vendor", kind: "text" },
      { key: "poNo", label: "PO no.", kind: "text" },
      { key: "orderNo", label: "Order no.", kind: "text" },
      { key: "item", label: "Item", kind: "text" },
      { key: "plant", label: "Plant", kind: "text" },
      { key: "qty", label: "Quantity", kind: "number", format: "plain" },
      { key: "invoiceNo", label: "Invoice no.", kind: "text" },
      { key: "photo", label: "Invoice photo", kind: "text" }, // the receipt's id when it has a photo: the page's cell opens it
      { key: "grnNo", label: "GRN no.", kind: "text" },
      { key: "grnDay", label: "GRN date", kind: "day" },
      { key: "grnQty", label: "GRN quantity", kind: "number", format: "plain" },
      { key: "difference", label: "Difference", kind: "number", format: "plain" }, // GRN quantity − arrival quantity
      { key: "note", label: "Note", kind: "text", wrap: true, width: 280 },
      { key: "enteredBy", label: "Entered by", kind: "text" },
      { key: "id", label: "id", kind: "text", hidden: true },
    ],
    null, // newest first
    async () => {
      const { loadReceipts } = await import("../drum-purchase/orders-load.ts");
      const { PLANT_NAME } = await import("../drum-purchase/settings.ts");
      return (await loadReceipts()).map((r) => ({
        arrivedOn: r.arrivedOn, state: r.cancelled ? "Cancelled" : r.grnNo ? "GRN matched" : "GRN awaited", vendor: r.vendor, poNo: r.poNo, orderNo: r.orderNo, item: r.item, plant: PLANT_NAME[r.plant], qty: r.qty, invoiceNo: r.invoiceNo, photo: r.hasPhoto ? String(r.id) : null,
        grnNo: r.grnNo, grnDay: r.grnDay, grnQty: r.grnQty, difference: r.difference, note: r.note, enteredBy: r.enteredBy, id: String(r.id),
      }));
    },
    50,
  ),
  "dp-po-check": def(
    "dp-po-check",
    "To check",
    [
      { key: "reason", label: "Reason", kind: "text", tones: { "Arrival without GRN": "warning", "Quantity differs": "warning", "GRN without order": "critical", "Excess received": "warning" } },
      { key: "detail", label: "What", kind: "text", wrap: true, width: 320 },
      { key: "orderNo", label: "Order no.", kind: "text" },
      { key: "vendor", label: "Vendor", kind: "text" },
      { key: "poNo", label: "PO no.", kind: "text" },
      { key: "item", label: "Item", kind: "text" },
      { key: "plant", label: "Plant", kind: "text" },
      { key: "qty", label: "Quantity", kind: "number", format: "plain" },
      { key: "grnNo", label: "GRN no.", kind: "text" },
      { key: "grnDay", label: "GRN date", kind: "day" },
      { key: "itemCode", label: "Item code", kind: "text" },
      { key: "receiptId", label: "receipt", kind: "number", format: "plain", hidden: true },
      { key: "lineId", label: "line", kind: "number", format: "plain", hidden: true },
      { key: "grns", label: "grns", kind: "text", hidden: true }, // the GRN lines the arrival can be matched to: "GRN no.|line|quantity|day", one a line
    ],
    null,
    async () => {
      const { loadToCheck } = await import("../drum-purchase/orders-load.ts");
      const { PLANT_NAME } = await import("../drum-purchase/settings.ts");
      return (await loadToCheck()).map((c) => ({
        reason: c.reason, detail: c.detail, orderNo: c.orderNo, vendor: c.vendor, poNo: c.poNo, item: c.item, plant: c.plant ? PLANT_NAME[c.plant] : null, qty: c.qty, grnNo: c.grn?.vrNo ?? null, grnDay: c.grn?.day ?? null, itemCode: c.itemCode,
        receiptId: c.receiptId, lineId: c.lineId, grns: (c.grn ? [c.grn] : c.grns).map((g) => `${g.vrNo}|${g.slNo}|${g.qty}|${g.day}`).join("\n") || null,
      }));
    },
    50,
  ),
  "dp-vendor-rates": def(
    "dp-vendor-rates",
    "Vendor rates",
    [
      { key: "vendor", label: "Vendor", kind: "text" },
      { key: "item", label: "Item", kind: "text" },
      { key: "plant", label: "Plant", kind: "text" },
      { key: "rate", label: "Rate (Rs)", kind: "number", format: "plain" },
      { key: "asOf", label: "As of", kind: "day" },
      { key: "state", label: "Confirmed", kind: "text", tones: { Confirmed: "good", "Not confirmed": "warning" } },
      { key: "confirmedBy", label: "Confirmed by", kind: "text" },
      { key: "source", label: "Source", kind: "text" },
      { key: "itemCode", label: "Item code", kind: "text" },
      { key: "id", label: "id", kind: "number", format: "plain", hidden: true },
    ],
    null,
    async () => {
      const { dbFor } = await import("../db.ts");
      const { PLANT_NAME } = await import("../drum-purchase/settings.ts");
      const d = dbFor("kgp");
      const [rates, items] = await Promise.all([d.dpVendorRate.findMany({ orderBy: [{ vendor: "asc" }, { itemCode: "asc" }, { id: "desc" }] }), d.dpItem.findMany({ select: { code: true, name: true } })]);
      const name = new Map(items.map((i) => [i.code, i.name]));
      return rates.map((r) => ({ vendor: r.vendor, item: name.get(r.itemCode) ?? r.itemCode, plant: PLANT_NAME[r.plant as DpPlant] ?? r.plant, rate: r.rate, asOf: r.asOf ? r.asOf.toISOString().slice(0, 10) : null, state: r.confirmedBy ? "Confirmed" : "Not confirmed", confirmedBy: r.confirmedBy, source: r.source, itemCode: r.itemCode, id: r.id }));
    },
  ),
  "dp-flags": def(
    "dp-flags",
    "Wrong entries flagged",
    [
      { key: "day", label: "Day", kind: "day" },
      { key: "plant", label: "Plant", kind: "text" },
      { key: "status", label: "Flag", kind: "text", tones: { "Production entry missing": "critical", "Flanges not issued": "warning", "Entered at the other plant": "neutral" } },
      { key: "flange", label: "Flange", kind: "text" },
      { key: "drums", label: "Drums entered", kind: "number", format: "plain" },
      { key: "drumCodes", label: "Drum codes", kind: "text" },
      { key: "flangesIssued", label: "Flanges issued", kind: "number", format: "plain" },
      { key: "perDrum", label: "Per drum", kind: "number", format: "plain" },
      { key: "withoutEntry", label: "Drums off", kind: "number", format: "plain" },
      { key: "what", label: "What it means", kind: "text" },
      { key: "month", label: "Month", kind: "text" },
    ],
    null, // latest day first
    async () => {
      const { loadProductionCheck } = await import("../drum-purchase/production.ts");
      const { PLANT_NAME } = await import("../drum-purchase/settings.ts");
      const all = [...(await loadProductionCheck("kgp")).rows, ...(await loadProductionCheck("dhulagori")).rows].filter((r) => r.status !== "Matched");
      all.sort((a, b) => b.day.localeCompare(a.day) || a.flangeName.localeCompare(b.flangeName));
      const other = (p: DpPlant) => PLANT_NAME[p === "kgp" ? "dhulagori" : "kgp"];
      return all.map((r) => ({
        day: r.day, plant: PLANT_NAME[r.plant], status: r.status, flange: r.flangeName, drums: r.drums, drumCodes: r.drumCodes || "–", flangesIssued: r.flangesIssued, perDrum: r.perDrum, withoutEntry: r.withoutEntry, month: r.month,
        what:
          r.status === "Entered at the other plant"
            ? r.withoutEntry < 0 ? `Drums entered here; their flanges issued at ${other(r.plant)}` : `Flanges issued here; the drums entered at ${other(r.plant)}`
            : r.status === "Flanges not issued" ? `Drums entered without their flanges issued, or the drum BOM is not ${r.perDrum} per drum (Sambhu to confirm)`
            : "Flanges issued to drum assembly with no drum production entry",
      }));
    },
    50,
  ),
  "dp-production-unmapped": def(
    "dp-production-unmapped",
    "Drums made with no flange in the BOM",
    [
      { key: "plant", label: "Plant", kind: "text" },
      { key: "code", label: "Drum code", kind: "text" },
      { key: "name", label: "Drum", kind: "text" },
      { key: "drums", label: "Drums entered", kind: "number", format: "plain" },
      { key: "first", label: "First", kind: "day" },
      { key: "last", label: "Last", kind: "day" },
      { key: "erp", label: "ERP flange issues point to", kind: "text" },
      { key: "status", label: "Status", kind: "text" },
    ],
    { key: "drums", dir: "desc" },
    async (s) => {
      const { loadProductionCheck } = await import("../drum-purchase/production.ts");
      const { WRONG_BOM } = await import("../drum-purchase/data.ts");
      const { PLANT_NAME } = await import("../drum-purchase/settings.ts");
      const list = s.machine === "ALL" ? [...(await loadProductionCheck("kgp")).unmapped, ...(await loadProductionCheck("dhulagori")).unmapped] : (await loadProductionCheck(plantOf(s))).unmapped;
      return list.map((u) => ({ plant: PLANT_NAME[u.plant], code: u.code, name: u.name, drums: r1(u.drums), first: u.first, last: u.last, erp: u.suggestedName ? `${u.suggestedName} (${u.explained} of ${r1(u.drums)} drums; counted on it above)` : "no clear flange: not checked", status: WRONG_BOM }));
    },
    10,
  ),
} satisfies Record<string, RowsTableDef>;
