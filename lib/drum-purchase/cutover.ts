// Moving from the sheet to the app (guide of 23-Dec-26, section 8): what the cutover would do with every row of the
// sheet's "Drum Requisition for delivery" tab, worked out without writing anything, so the same list is the dry run
// (for Puja and Nilanjana to agree) and what the cutover then writes. Also the vendor details of the DRUM INDENT
// sheet's "VENDOR'S DETAILS" tab. Pure; the reads and writes are in cutover-run.ts.
import type { SheetRow } from "./import.ts";
import type { DpPlant } from "./settings.ts";

/** A requisition the app holds. `closedInApp`: closed short in the app; `onOrder`: it has an order in the app. */
export type AppReq = {
  reqNo: number; source: string; itemText: string; itemCode: string | null; qty: number; delivered: number; status: string | null; approval: string | null;
  needBy: string | null; sheetRef: string | null; closedInApp: boolean; onOrder: boolean;
};
/** `needBy`: the sheet's needed-by date, taken only for a requisition that is still open (the column is not kept up for old rows). */
export type NewReq = { reqNo: number; sheetRef: string | null; itemCode: string | null; needBy: string | null; row: SheetRow };
export type ReqSet = { delivered?: number; status?: "PENDING" | "CLOSED" | null; approval?: "APPROVED" | "CANCELLED" | null; needBy?: string; itemCode?: string };
export type ReqChange = { reqNo: number; row: number; set: ReqSet; was: Record<string, unknown> };
/** An order placed before the cutover (sheet status PENDING), for what is still to come of the requisition. */
export type Opening = { reqNo: number; plant: DpPlant; itemCode: string; qty: number };
export type CutoverPlan = {
  /** Sheet rows the app does not hold: new requisitions. */
  create: NewReq[];
  /** Requisitions the app holds whose figures the sheet has moved on from. */
  update: ReqChange[];
  opening: Opening[];
  /** Rows given another number than the sheet's (the number is used twice in the sheet, or by another request in the app). */
  renumbered: string[];
  /** Requisitions already worked on in the app (ordered, or closed there): the sheet no longer changes them. */
  untouched: string[];
  /** Open rows whose item the item list does not name: they cannot be ordered until someone matches them. */
  unmatched: string[];
  /** Doubtful cells of the open and the new rows, for the plant to confirm. */
  notes: string[];
};

const norm = (s: string) => s.toUpperCase().replace(/["'`]/g, "").replace(/\s+/g, "");
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const refNo = (ref: string | null) => Number(/^(\d+) \(row \d+\)$/.exec(ref ?? "")?.[1] ?? NaN);

/**
 * The cutover's plan. `match`: the item code a row's text names (matchItem); `tol`: the closing tolerance of a quantity.
 * A sheet number that is free in the app is kept. One the sheet uses twice, or that is another request in the app,
 * gets the next free number, with the sheet's own number and row kept as its sheet reference ("477 (row 493)").
 * Run again, it finds the rows of the earlier run (by number, or by sheet reference and text) and creates nothing twice.
 */
export function cutoverPlan(rows: SheetRow[], app: AppReq[], o: { match: (text: string) => string | null; tol: (itemCode: string | null, qty: number) => number }): CutoverPlan {
  const p: CutoverPlan = { create: [], update: [], opening: [], renumbered: [], untouched: [], unmatched: [], notes: [] };
  const byNo = new Map(app.map((a) => [a.reqNo, a]));
  const claimed = new Set<number>(); // app requisitions already paired with a sheet row
  const seen = new Set<number>(); // sheet numbers an earlier row has used
  let next = Math.max(0, ...app.map((a) => a.reqNo), ...rows.map((r) => r.reqNo));
  for (const r of rows) {
    const repeat = seen.has(r.reqNo);
    seen.add(r.reqNo);
    const code = o.match(r.itemText);
    const sameText = (a: AppReq) => norm(a.itemText) === norm(r.itemText);
    // The app's requisition this row already is: the one imported under its number, or one given another number before.
    const own = repeat ? undefined : byNo.get(r.reqNo);
    const mine = (own && own.source === "sheet" && !own.sheetRef && !claimed.has(own.reqNo) ? own : undefined) ?? app.find((a) => !claimed.has(a.reqNo) && refNo(a.sheetRef) === r.reqNo && sameText(a));
    // What the requisition is after the cutover. One already worked on in the app (ordered, or closed there) keeps the app's figures.
    const kept = mine && (mine.onOrder || mine.closedInApp) ? mine : null;
    const itemCode = mine?.itemCode ?? code;
    const status = kept ? kept.status : r.status;
    const approval = kept ? kept.approval : (r.approval ?? mine?.approval ?? null);
    const left = r3(r.qty - (kept ? kept.delivered : r.delivered));
    const open = status !== "CLOSED" && approval !== "CANCELLED" && left > o.tol(itemCode, r.qty);
    let reqNo: number;
    if (mine) {
      claimed.add(mine.reqNo);
      reqNo = mine.reqNo;
      const set: ReqSet = {};
      if (!kept) {
        if (Math.abs(mine.delivered - r.delivered) > 1e-9) set.delivered = r.delivered;
        if (mine.status !== r.status) set.status = r.status;
        if (r.approval && mine.approval !== r.approval) set.approval = r.approval; // an approval given in the app is not taken away by a blank cell
      } else if (Math.abs(mine.delivered - r.delivered) > 1e-9 || mine.status !== r.status || (r.approval && mine.approval !== r.approval))
        p.untouched.push(`#${mine.reqNo} (row ${r.row}): ${mine.onOrder ? "has an order in the app" : "was closed in the app"}; the sheet says delivered ${r.delivered}, status ${r.status ?? "blank"}, approval ${r.approval ?? "blank"}`);
      if (open && !mine.needBy && r.needBy) set.needBy = r.needBy;
      if (!mine.itemCode && code) set.itemCode = code;
      if (!sameText(mine)) p.notes.push(`#${mine.reqNo} (row ${r.row}): the item reads "${r.itemText}" in the sheet and "${mine.itemText}" in the app: not changed`);
      if (Object.keys(set).length) p.update.push({ reqNo, row: r.row, set, was: Object.fromEntries(Object.keys(set).map((k) => [k, mine[k as keyof AppReq]])) });
    } else {
      const free = !repeat && !byNo.has(r.reqNo);
      reqNo = free ? r.reqNo : ++next;
      if (!free) p.renumbered.push(`Row ${r.row}: sheet no. ${r.reqNo} ${repeat ? "is used twice in the sheet" : "is another request in the app"}: it becomes ${reqNo} (${r.itemText}, ${r.qty})`);
      p.create.push({ reqNo, sheetRef: free ? null : `${r.reqNo} (row ${r.row})`, itemCode: code, needBy: open ? r.needBy : null, row: r });
    }
    if (!open) continue;
    for (const n of r.notes) p.notes.push(`#${reqNo} (row ${r.row}): ${n}`);
    if (!itemCode) p.unmatched.push(`#${reqNo} (row ${r.row}): "${r.itemText}", ${left} left${status === "PENDING" ? " (ordered already: no opening order can be made)" : ""}`);
    // Status PENDING in the sheet = ordered already: an opening order for what is still to come.
    else if (status === "PENDING" && !mine?.onOrder) p.opening.push({ reqNo, plant: r.plant, itemCode, qty: left });
  }
  return p;
}

const cell = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();

export type SheetVendor = { name: string; supplierCode: string | null; email: string | null; phone: string | null; row: number };
/** A cell of the rate columns as written: rates there are mixed with plants and quantities ("K-380-1775"), so none is imported; a person reads each. */
export type RateCell = { vendor: string; item: string; cell: string };

/**
 * The "VENDOR'S DETAILS" tab (header on row 4: A vendor, B supplier code, C mail, D number; the item columns hold
 * rates) → the vendors with what is certainly a mail address and a phone number, and the rate cells as written.
 */
export function parseVendors(rows: unknown[][]): { vendors: SheetVendor[]; rates: RateCell[]; notes: string[] } {
  const vendors: SheetVendor[] = [];
  const rates: RateCell[] = [];
  const notes: string[] = [];
  const h = rows.findIndex((r) => /^VENDORS?$/i.test(cell(r?.[0])));
  if (h < 0) return { vendors, rates, notes: ["The header row (VENDORS in column A) was not found: nothing read"] };
  const head = rows[h].map(cell);
  for (let i = h + 1; i < rows.length; i++) {
    const r = rows[i] ?? [];
    const name = cell(r[0]).toUpperCase();
    if (!name) continue; // the "highest / lowest in 5 years" lines
    const mail = cell(r[2]).toLowerCase();
    const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail) ? mail : null;
    const digits = cell(r[3]).replace(/\D/g, "");
    const phone = digits.length === 10 ? digits : digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : null;
    if (mail && !email) notes.push(`Row ${i + 1} ${name}: "${cell(r[2])}" is not a mail address: left out`);
    if (cell(r[3]) && !phone) notes.push(`Row ${i + 1} ${name}: "${cell(r[3])}" is not a 10-digit number: left out`);
    const v = { name, supplierCode: cell(r[1]).toUpperCase() || null, email, phone, row: i + 1 };
    const was = vendors.find((x) => x.name === name);
    if (was) {
      notes.push(`Row ${i + 1}: ${name} is in the tab twice (also row ${was.row}): one vendor, the first row's details kept${was.phone && phone && was.phone !== phone ? `; the other number is ${phone}` : ""}`);
      was.supplierCode ??= v.supplierCode;
      was.email ??= v.email;
      was.phone ??= v.phone;
    } else vendors.push(v);
    for (let c = 7; c < r.length; c++) if (cell(r[c]) && head[c]) rates.push({ vendor: name, item: head[c], cell: cell(r[c]) });
  }
  return { vendors, rates, notes };
}

export type AppVendor = { name: string; aliases: string[]; supplierCode: string | null; phone: string | null; email: string | null };
export type VendorPlan = {
  /** Vendors the app does not hold. */
  add: SheetVendor[];
  /** Vendors the app holds under that name: only their blank details are filled. */
  fill: { name: string; set: { supplierCode?: string; phone?: string; email?: string } }[];
  /** Vendors that look like one the app holds under a shorter name: not put in, for a person to decide (guide open question 9). */
  alike: { sheet: SheetVendor; app: string[] }[];
};

/** What the vendor import would do: add, fill blank details, or leave a look-alike for a person. Nothing typed in the app is overwritten. */
export function vendorPlan(sheet: SheetVendor[], app: AppVendor[]): VendorPlan {
  const key = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  const p: VendorPlan = { add: [], fill: [], alike: [] };
  for (const v of sheet) {
    const k = key(v.name);
    const exact = app.find((a) => key(a.name) === k || a.aliases.some((x) => key(x) === k));
    if (exact) {
      const set = { ...(!exact.supplierCode && v.supplierCode ? { supplierCode: v.supplierCode } : {}), ...(!exact.phone && v.phone ? { phone: v.phone } : {}), ...(!exact.email && v.email ? { email: v.email } : {}) };
      if (Object.keys(set).length) p.fill.push({ name: exact.name, set });
      continue;
    }
    const like = app.filter((a) => key(a.name).split(" ")[0] === k.split(" ")[0]);
    if (like.length) p.alike.push({ sheet: v, app: like.map((a) => a.name) });
    else p.add.push(v);
  }
  return p;
}
