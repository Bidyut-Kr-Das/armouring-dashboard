// The cutover's reads and writes (guide of 23-Dec-26, section 8; the rules are in cutover.ts). The sheets are read with
// the app's service account and never written. `cutoverDryRun` writes nothing and also runs on a database the drum
// order migrations are not applied to yet; `applyCutover` writes everything in one transaction. Server only.
import type { PrismaClient } from "../generated/prisma/client.ts";
import { matchItem, nextReqNo } from "./data.ts";
import { cutoverPlan, parseVendors, vendorPlan, type AppReq, type CutoverPlan } from "./cutover.ts";
import { parseRows, type SheetRow } from "./import.ts";
import { tolOf } from "./orders.ts";
import { DP_SETTINGS, TO_FILL, withDefaults } from "./settings.ts";

export const DRUM_SHEET = "1cg5hKJqPFeo7Shqwl7CyVOtxhxNroLiY0bSKFV1KUGs";
export const INDENT_SHEET = "1ouQeYujjZxM0yPDJwJcV-f7heyTrsBrthbPRRr58yM4";

/** The two tabs as they stand now: every requisition row, and the vendor tab's rows. */
export async function readCutoverSheets(): Promise<{ rows: SheetRow[]; vendorRows: unknown[][] }> {
  const { batchGet } = await import("../sheets/client.ts");
  const [[req], [ven]] = await Promise.all([batchGet(DRUM_SHEET, ["'Drum Requisition for delivery'!A:Q"]), batchGet(INDENT_SHEET, ["'VENDOR''S DETAILS'!A:AZ"])]);
  return { rows: parseRows(req), vendorRows: ven };
}

type Db = Pick<PrismaClient, "$queryRaw" | "dpRequisition" | "dpItem" | "dpOrderReq" | "setting" | "dpVendor">;
const dayOf = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const date = (d: string) => new Date(`${d}T00:00:00Z`);

/** Whether the drum order migrations are applied here (the columns and tables of 23-Dec-26). */
export async function migrated(db: Pick<PrismaClient, "$queryRaw">) {
  const [r] = await db.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'dp_requisitions' AND column_name = 'sheet_ref'`;
  return (r?.n ?? 0) > 0;
}

/** The plan against what the app holds now. Reads only. */
async function planOn(db: Db, rows: SheetRow[]): Promise<{ plan: CutoverPlan; migrated: boolean }> {
  const done = await migrated(db);
  const old = { reqNo: true, source: true, itemText: true, itemCode: true, qty: true, delivered: true, status: true, approval: true } as const;
  const [items, setting, reqs, onOrder] = await Promise.all([
    db.dpItem.findMany(),
    db.setting.findUnique({ where: { key: DP_SETTINGS } }),
    // Before the migration the new columns are not there: only the old ones are asked for.
    done ? db.dpRequisition.findMany({ select: { ...old, needBy: true, sheetRef: true, closedAt: true } }) : db.dpRequisition.findMany({ select: old }),
    done ? db.dpOrderReq.findMany({ where: { line: { order: { status: { not: "CANCELLED" } } } }, select: { reqNo: true } }) : [],
  ]);
  const settings = withDefaults(setting?.value);
  const unit = new Map(items.map((i) => [i.code, i.unit]));
  const ordered = new Set(onOrder.map((x) => x.reqNo));
  const app: AppReq[] = reqs.map((r) => {
    const x = r as typeof r & { needBy?: Date | null; sheetRef?: string | null; closedAt?: Date | null };
    return { reqNo: r.reqNo, source: r.source, itemText: r.itemText, itemCode: r.itemCode, qty: r.qty, delivered: r.delivered, status: r.status, approval: r.approval, needBy: dayOf(x.needBy ?? null), sheetRef: x.sheetRef ?? null, closedInApp: !!x.closedAt, onOrder: ordered.has(r.reqNo) };
  });
  return { plan: cutoverPlan(rows, app, { match: (text) => matchItem(text, items), tol: (code, qty) => tolOf(code ? unit.get(code) : null, qty, settings) }), migrated: done };
}

/** The dry run: what the cutover would do. Writes nothing. */
export const cutoverDryRun = (db: Db, rows: SheetRow[]) => planOn(db, rows);

/**
 * The cutover itself, in one transaction, under the requisition numbering's lock: new requisitions, the sheet's later
 * figures on the ones the app holds, and an opening order per requisition already ordered (vendor "To fill", PO number
 * blank, GRNs up to `day` already counted in the sheet's delivered figure). Safe to run again: nothing is made twice.
 */
export async function applyCutover(db: PrismaClient, rows: SheetRow[], o: { day: string; by: string }): Promise<CutoverPlan & { orders: number }> {
  if (!(await migrated(db))) throw new Error("The drum order migrations are not applied to this database: run `npx prisma migrate deploy` first.");
  return db.$transaction(
    async (tx) => {
      await nextReqNo(tx); // takes the numbering lock for the whole transaction: nobody raises a requisition meanwhile
      const { plan } = await planOn(tx, rows);
      if (plan.create.length)
        await tx.dpRequisition.createMany({
          data: plan.create.map(({ reqNo, sheetRef, itemCode, needBy, row: r }) => ({
            reqNo, date: r.date ? date(r.date) : null, requester: r.requester, plant: r.plant, itemText: r.itemText, itemCode, mcNo: r.mcNo, qty: r.qty, delivered: r.delivered, status: r.status, approval: r.approval,
            approvedBy: r.approval ? "SANJAY SIR / SAMBHU SIR (sheet)" : null, remarks: r.remarks, source: "sheet", importNote: r.notes.join("; ") || null, createdBy: o.by, needBy: needBy ? date(needBy) : null, sheetRef,
          })),
        });
      for (const u of plan.update) {
        const { needBy, ...set } = u.set;
        await tx.dpRequisition.update({ where: { reqNo: u.reqNo }, data: { ...set, ...(needBy ? { needBy: date(needBy) } : {}) } });
      }
      if (plan.opening.length) await tx.dpVendor.upsert({ where: { name: TO_FILL }, create: { name: TO_FILL, active: false }, update: {} }); // not active: no new order is placed with it
      for (const x of plan.opening)
        await tx.dpOrder.create({
          data: {
            plant: x.plant, vendor: TO_FILL, orderedOn: date(o.day), source: "opening", receiptsAfter: date(o.day), createdBy: o.by,
            remark: "Ordered before the move to the app (the sheet's status was PENDING): vendor and PO no. to fill",
            lines: { create: [{ itemCode: x.itemCode, qty: x.qty, reqs: { create: [{ reqNo: x.reqNo, qty: x.qty }] } }] },
          },
        });
      const log = (tbl: string, key: string, field: string, oldValue: string | null, newValue: string) => ({ by: o.by, tbl, key, field, oldValue, newValue });
      await tx.dpChange.createMany({
        data: [
          log("requisition", "cutover", "cutover", null, `${plan.create.length} new, ${plan.update.length} changed, ${plan.opening.length} opening orders, ${plan.renumbered.length} given another number; cutover day ${o.day}`),
          ...plan.create.filter((c) => c.sheetRef).map((c) => log("requisition", String(c.reqNo), "sheet no.", null, c.sheetRef!)),
          ...plan.update.map((u) => log("requisition", String(u.reqNo), "cutover", JSON.stringify(u.was), JSON.stringify(u.set))),
          ...plan.opening.map((x) => log("requisition", String(x.reqNo), "opening order", null, `${x.qty} × ${x.itemCode}, vendor to fill`)),
        ],
      });
      return { ...plan, orders: plan.opening.length };
    },
    { timeout: 180_000, maxWait: 15_000 },
  );
}

/** The vendor tab against the vendors the app holds: what would be added, filled or left for a person, and the rate cells (never imported). */
export async function vendorDryRun(db: Pick<PrismaClient, "dpVendor" | "$queryRaw">, vendorRows: unknown[][]) {
  const sheet = parseVendors(vendorRows);
  const done = await migrated(db);
  const have = done ? await db.dpVendor.findMany() : (await db.dpVendor.findMany({ select: { name: true, aliases: true } })).map((v) => ({ ...v, supplierCode: null, phone: null, email: null }));
  return { ...vendorPlan(sheet.vendors, have), rates: sheet.rates, notes: sheet.notes };
}

/** Puts the vendor details in: new vendors added, blank details of known ones filled. Rates and look-alikes are left to a person. */
export async function applyVendors(db: PrismaClient, vendorRows: unknown[][], by: string) {
  if (!(await migrated(db))) throw new Error("The drum order migrations are not applied to this database: run `npx prisma migrate deploy` first.");
  const p = await vendorDryRun(db, vendorRows);
  await db.$transaction([
    ...p.add.map((v) => db.dpVendor.create({ data: { name: v.name, supplierCode: v.supplierCode, phone: v.phone, email: v.email } })),
    ...p.fill.map((f) => db.dpVendor.update({ where: { name: f.name }, data: f.set })),
    db.dpChange.create({ data: { by, tbl: "vendor", key: "cutover", field: "imported", oldValue: null, newValue: `${p.add.length} vendors added, ${p.fill.length} filled, ${p.alike.length} look-alikes left, from the DRUM INDENT sheet` } }),
  ]);
  return p;
}
