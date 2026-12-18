// Source snapshots (Deepak 01-Dec-26, Part 3): what each sync read, so the inputs in force at any past cut-off can be
// planned again, and SFG's manual PD/Done edits keep their old value (SFG itself keeps only the latest).
import { createHash } from "node:crypto";
import type { PrismaClient } from "../generated/prisma/client.ts";
import type { Clone } from "./clone.ts";
import type { Tables } from "./sources.ts";

type Raw = Record<string, unknown>;
export type SnapshotData = { tables: Tables; inputs: Raw[]; ed: Clone["ed"]["sums"]; splits: Clone["splits"] };
type Db = Pick<PrismaClient, "sourceSnapshot" | "sfgInputChange">;
const text = (v: unknown) => String(v ?? "").trim();

/** The planner's tables plus SFG's raw PD/Done records, ED running totals and split lines of the planned orders only. */
export function snapshotData(tables: Tables, clone: Clone | null): SnapshotData {
  const orders = new Set(tables.lines.map((l) => l.prodOrder));
  const mine = (lk: string) => orders.has(lk.split("||")[0]);
  return {
    tables,
    inputs: (clone?.inputs ?? []).filter((r) => mine(text(r.line_id))),
    ed: (clone?.ed.sums ?? []).filter((s) => mine(s.lk)),
    splits: Object.fromEntries(Object.entries(clone?.splits ?? {}).filter(([lk]) => mine(lk))),
  };
}

/** PD/Done records whose done tick or PD changed between two snapshots, with SFG's own time and user of the edit. */
export function inputChanges(before: Raw[], after: Raw[]) {
  const was = new Map(before.map((r) => [text(r.line_id), r]));
  return after.flatMap((r) => {
    const b = was.get(text(r.line_id));
    if (!b || (text(b.done) === text(r.done) && text(b.prod_done) === text(r.prod_done))) return [];
    return [{ lineId: text(r.line_id), updatedAt: text(r.updated_at) || null, updatedBy: text(r.updated_by) || null, oldDone: text(b.done), newDone: text(r.done), oldPd: text(b.prod_done), newPd: text(r.prod_done) }];
  });
}

/**
 * Stores what this sync read and returns the snapshot's id. The same data as the newest snapshot only moves its
 * last_seen_at. A new snapshot logs the PD/Done edits made since the one before it.
 */
export async function storeSnapshot(db: Db, data: SnapshotData, sfgPulledAt: string | null, trigger: "sync" | "card"): Promise<number> {
  const json = JSON.stringify(data);
  const fingerprint = createHash("sha256").update(json).digest("hex");
  const last = await db.sourceSnapshot.findFirst({ orderBy: { takenAt: "desc" } });
  if (last?.fingerprint === fingerprint) {
    await db.sourceSnapshot.update({ where: { id: last.id }, data: { lastSeenAt: new Date() } });
    return last.id;
  }
  const snap = await db.sourceSnapshot.create({ data: { trigger, sfgPulledAt, fingerprint, data: JSON.parse(json) } });
  const changes = last ? inputChanges((last.data as SnapshotData).inputs ?? [], data.inputs) : [];
  if (changes.length) await db.sfgInputChange.createMany({ data: changes.map((c) => ({ ...c, snapshotId: snap.id })) });
  return snap.id;
}

/** How far back a new card version may take its SFG data from (user, 11-Dec-26: "a rolling window of 2 days"). */
export const SFG_PICK_DAYS = 2;

/** The inputs in force at `at`: the newest snapshot taken at or before it; null when none is that old. */
export async function snapshotAt(db: Db, at: Date) {
  return db.sourceSnapshot.findFirst({ where: { takenAt: { lte: at } }, orderBy: { takenAt: "desc" } });
}

/**
 * Orders of approved lots that a chosen (older) SFG pull does not hold, taken from the next pull that does: their lines,
 * SFG order row, BOM and drum (MD 18-Dec-26: P126Y HT orders came in only after the CR-B-04 HOD fix, so a card on
 * 17-Dec 16:42 data had none of them). Returns the tables with them added and, per pull used, the orders filled.
 */
export function fillMissing(base: Tables, need: string[], later: { sfgPulledAt: string | null; tables: Tables }[]) {
  const have = new Set(base.lines.map((l) => l.prodOrder));
  let todo = need.filter((o) => !have.has(o));
  const out: Tables = { ...base, lines: [...base.lines], sfgOrders: [...base.sfgOrders], bom: [...base.bom], drums: [...base.drums] };
  const filled: { pulledAt: string; orders: string[] }[] = [];
  for (const snap of later) {
    if (!todo.length) break;
    const t = snap.tables;
    const got = todo.filter((o) => t.lines.some((l) => l.prodOrder === o));
    if (!got.length) continue;
    const g = new Set(got);
    const lines = t.lines.filter((l) => g.has(l.prodOrder));
    out.lines.push(...lines);
    out.sfgOrders.push(...t.sfgOrders.filter((o) => g.has(o.prodOrder) && !out.sfgOrders.some((x) => x.prodOrder === o.prodOrder)));
    const boms = new Set(lines.flatMap((l) => (l.sfgBom ? [l.sfgBom] : [])));
    const known = new Set(out.bom.map((b) => b.sfgBom));
    out.bom.push(...t.bom.filter((b) => boms.has(b.sfgBom) && !known.has(b.sfgBom)));
    out.drums.push(...t.drums.filter((d) => g.has(d.prodOrder) && !out.drums.some((x) => x.prodOrder === d.prodOrder)));
    filled.push({ pulledAt: snap.sfgPulledAt ?? "", orders: got });
    todo = todo.filter((o) => !g.has(o));
  }
  return { tables: out, filled };
}
