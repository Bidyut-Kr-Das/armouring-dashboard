// Drum purchase: reads for the board and the tables (guide 6.2 screens 1–2, phase 2). The need comes from the plant's
// latest card issue (card_drum_need: drums still to assemble, with their ready-by date), mapped to flanges through the
// drum BOM; stock is the ERP snapshot of both plants; supply is the open requisition balance. Server only.
import type { PrismaClient } from "../generated/prisma/client.ts";
import { dbFor } from "../db.ts";
import { plantToday } from "../club/load.ts";
import { drumFlange, matchFlange, parseFlange, parseLegging } from "./flange.ts";
import { netFlanges, planBacked, type BoardRow, type FlangeIn, type NeedLine, type OpenReq } from "./netting.ts";
import { loadOrderState, reqProgress, type OrderState } from "./receipts.ts";
import { DP_PLANTS, DP_SETTINGS, PLANT_NAME, withDefaults, type DpPlant, type DpSettings } from "./settings.ts";

type ItemLite = { code: string; name: string; kind: string; dia: number | null; thick: number | null; c: number | null; seg: number };
const norm = (s: string) => s.toUpperCase().replace(/["'`]/g, "").replace(/\s+/g, "");

/**
 * The item a requisition's text names: a flange by diameter × thickness × C, a legging by inner / outer, length and
 * thickness when exactly one item is that ("INNER LEGGINGS 32X30" is "INNER LEGGING 32 x 30 MM HARD"), anything else by
 * its exact name; null if unclear.
 */
export function matchItem(text: string, items: ItemLite[]): string | null {
  const f = parseFlange(text);
  if (f) return matchFlange(f, items.filter((i) => i.kind === "flange"));
  const l = parseLegging(text);
  if (l) {
    const hit = items.filter((i) => {
      const x = i.kind === l.kind ? parseLegging(i.name) : null;
      return x?.len === l.len && x.thick === l.thick;
    });
    if (hit.length === 1) return hit[0].code;
  }
  const n = norm(text);
  return items.find((i) => norm(i.name) === n)?.code ?? null;
}

/** A drum the BOM gives no flange for (Puja 12-Dec-26): marked as a wrong BOM, for Sambhu to confirm. */
export const BOM_CONFIRMS = "Sambhu (sambhu@laserpowerinfra.com)";
export const WRONG_BOM = `Wrong BOM – ${BOM_CONFIRMS} to confirm`;

const db = () => dbFor("kgp"); // drum purchase tables: main schema, plant column

export async function dpSettings(): Promise<DpSettings> {
  return withDefaults((await db().setting.findUnique({ where: { key: DP_SETTINGS } }))?.value);
}

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/**
 * The next requisition number, inside a transaction: people and the system both create requisitions, so max + 1 alone
 * can give two of them the same number. The lock is held until the transaction ends.
 */
export async function nextReqNo(tx: Pick<PrismaClient, "$queryRaw" | "dpRequisition">): Promise<number> {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(7340012)::text`; // any fixed number: the requisition numbering's lock
  return ((await tx.dpRequisition.aggregate({ _max: { reqNo: true } }))._max.reqNo ?? 0) + 1;
}

/** The requirement board's tabs and the kinds of material each nets (guide of 23-Dec-26, 5.6). Outer leggings are not here: they follow the DI date, not the drum BOM. */
export const BOARD_KINDS = { flange: ["flange"], inner: ["inner_batten"], rods: ["tie_rod", "bush_plate"] } as const;
export type BoardKind = keyof typeof BOARD_KINDS;
const BOARDS = Object.keys(BOARD_KINDS) as BoardKind[];
const KIND_WORD: Record<BoardKind, string> = { flange: "flange", inner: "inner legging", rods: "tie rod or plate" };

type CardDrum = { plant: DpPlant; drumCode: string | null; drumSize: string; drums: number; readyBy: string; orders: string };

/** Drums still to make on each plant's latest card, and the Drum Stock sheet's rows as the Kharagpur card read them. */
async function cardDrums() {
  const drums: CardDrum[] = [];
  const issues: Record<DpPlant, string | null> = { kgp: null, dhulagori: null };
  const sheetRows: { drumCode: string; flangesKgp: number | null; flangesPp: number | null }[] = [];
  for (const plant of DP_PLANTS) {
    const p = dbFor(plant);
    const issue = await p.cardIssue.findFirst({ where: { drumNeed: { some: {} } }, orderBy: { id: "desc" }, select: { id: true, version: true } }).catch(() => null);
    if (!issue) continue;
    issues[plant] = issue.version;
    const [need, stock] = await Promise.all([p.cardDrumNeed.findMany({ where: { issueId: issue.id, toAssemble: { gt: 0 } } }), p.cardDrumStock.findMany({ where: { issueId: issue.id } })]);
    for (const n of need) drums.push({ plant, drumCode: n.drumCode, drumSize: n.drumSize, drums: n.toAssemble, readyBy: day(n.readyBy)!, orders: n.prodOrder });
    if (plant === "kgp") sheetRows.push(...stock);
  }
  return { drums, issues, sheetRows };
}

/** The card's drums as need of one board's material, through the drum BOM; drums the BOM gives nothing for are returned apart. */
function needOf(card: Awaited<ReturnType<typeof cardDrums>>, items: ItemLite[], bom: { drumCode: string; itemCode: string; qtyPerDrum: number }[], board: BoardKind) {
  const kinds: readonly string[] = BOARD_KINDS[board];
  const kind = new Map(items.map((i) => [i.code, i.kind]));
  const byDrum = Map.groupBy(bom.filter((x) => kinds.includes(kind.get(x.itemCode) ?? "")), (x) => x.drumCode);
  const flangeItems = items.filter((i) => i.kind === "flange");
  const lines: NeedLine[] = [];
  const missing: (CardDrum & { who: string })[] = [];
  for (const n of card.drums) {
    let parts = ((n.drumCode && byDrum.get(n.drumCode)) || []).map((x) => ({ code: x.itemCode, per: x.qtyPerDrum }));
    if (board === "flange") {
      // One flange item per drum: the BOM's, else the flange the drum's size names (2 per drum).
      if (parts.length) parts = parts.slice(-1);
      else {
        const df = drumFlange(n.drumSize);
        const code = df ? matchFlange(df, flangeItems) : null;
        if (code) parts = [{ code, per: 2 }];
      }
    }
    if (!parts.length) {
      missing.push({ ...n, who: /STEEL/i.test(n.drumSize) ? "Steel drum: no wooden flange (steel drums are not in this phase)" : board === "flange" ? `${WRONG_BOM}${n.drumCode ? "" : " (no drum code on the order)"}` : `No ${KIND_WORD[board]} for this drum in the drum BOM – ${BOM_CONFIRMS} to confirm` });
      continue;
    }
    for (const f of parts) lines.push({ plant: n.plant, flange: f.code, drums: n.drums, perDrum: f.per, readyBy: n.readyBy, window: "card", ref: n.orders });
  }
  // The Drum Stock sheet's flange figures (as the card read them), for checking against ERP: per flange, the largest.
  const sheet = new Map<string, { kgp: number | null; dhulagori: number | null }>();
  if (board === "flange")
    for (const s of card.sheetRows) {
      const f = byDrum.get(s.drumCode)?.at(-1)?.itemCode;
      if (!f) continue;
      const was = sheet.get(f) ?? { kgp: null, dhulagori: null };
      sheet.set(f, { kgp: Math.max(was.kgp ?? -1, s.flangesKgp ?? -1) < 0 ? null : Math.max(was.kgp ?? 0, s.flangesKgp ?? 0), dhulagori: Math.max(was.dhulagori ?? -1, s.flangesPp ?? -1) < 0 ? null : Math.max(was.dhulagori ?? 0, s.flangesPp ?? 0) });
    }
  return { lines, missing, sheet };
}

export type Board = {
  plant: DpPlant; kind: BoardKind; rows: (BoardRow & { unit: string; sheetStock: number | null; awaiting: number; awaitingNos: number[] })[]; missing: ReturnType<typeof needOf>["missing"];
  issue: string | null; stockAsOf: string | null; settings: DpSettings; backed: Map<number, boolean>;
};

/** Everything the boards are worked out from, read once. */
async function boardInputs(state?: OrderState) {
  const d = db();
  const [orders, settings, items, bom, stock, reqs, rules, card] = await Promise.all([
    state ?? loadOrderState(),
    dpSettings(),
    d.dpItem.findMany(),
    d.dpDrumBom.findMany(),
    d.dpStock.findMany({ where: { source: "erp" } }),
    d.dpRequisition.findMany({ where: { OR: [{ status: null }, { status: "PENDING" }], NOT: { approval: "CANCELLED" }, itemCode: { not: null } } }),
    d.dpVendorRule.findMany({ where: { active: true, leadDays: { not: null } }, orderBy: { priority: "asc" } }),
    cardDrums(),
  ]);
  return { orders, settings, items, bom, stock, reqs, rules, card };
}

/** One plant's board of one kind of material, from the inputs. */
function boardOf(inp: Awaited<ReturnType<typeof boardInputs>>, plant: DpPlant, today: string, kind: BoardKind): Board {
  const { orders, settings, items, bom, stock, reqs, rules, card } = inp;
  const kinds: readonly string[] = BOARD_KINDS[kind];
  const mine = items.filter((i) => kinds.includes(i.kind));
  const codes = new Set(mine.map((i) => i.code));
  const need = needOf(card, items, bom, kind);
  const haveStock = stock.length > 0;
  const qty = new Map(stock.map((s) => [`${s.plant}|${s.itemCode}`, s.qty]));
  const flanges: FlangeIn[] = mine.map((i) => ({ code: i.code, name: i.name, kind: i.kind, stock: { kgp: haveStock ? (qty.get(`kgp|${i.code}`) ?? 0) : null, dhulagori: haveStock ? (qty.get(`dhulagori|${i.code}`) ?? 0) : null } }));
  // System indents awaiting approval are proposals, not supply: the board leaves them out and shows them apart.
  const proposal = (r: (typeof reqs)[number]) => r.source === "auto" && r.approval === null;
  const awaiting = new Map<string, { qty: number; reqNos: number[] }>();
  for (const r of reqs.filter((r) => proposal(r) && r.plant === plant)) {
    const a = awaiting.get(r.itemCode!) ?? { qty: 0, reqNos: [] };
    a.qty += r.qty;
    a.reqNos.push(r.reqNo);
    awaiting.set(r.itemCode!, a);
  }
  // What the ERP GRNs of its orders have received leaves the open balance: that material is in stock now, and would
  // count twice. A typed arrival does not: ERP stock rises only at GRN.
  const open: OpenReq[] = reqs.filter((r) => !proposal(r) && codes.has(r.itemCode!)).map((r) => ({ reqNo: r.reqNo, plant: r.plant as DpPlant, flange: r.itemCode!, balance: Math.max(0, r.qty - r.delivered - (orders.byReq.get(r.reqNo)?.grn ?? 0)) }));
  const kindOf = new Map(mine.map((i) => [i.code, i.kind]));
  const rule = (code: string) => {
    const r = rules.find((x) => x.plant === plant && (x.itemGroup === code || x.itemGroup === kindOf.get(code)));
    return r ? { leadDays: r.leadDays, perQty: r.perQty } : null;
  };
  const all = DP_PLANTS.map((p) => netFlanges(p, flanges, need.lines, open, { today, settings, rule }));
  const toBuy = new Map(all.flatMap((rows, i) => rows.map((r) => [`${DP_PLANTS[i]}|${r.code}`, r.toBuy] as const)));
  const unit = new Map(mine.map((i) => [i.code, i.unit]));
  const rows = all[DP_PLANTS.indexOf(plant)].map((r) => ({ ...r, unit: unit.get(r.code) ?? "NO", sheetStock: need.sheet.get(r.code)?.[plant] ?? null, awaiting: awaiting.get(r.code)?.qty ?? 0, awaitingNos: awaiting.get(r.code)?.reqNos ?? [] }));
  const asOf = stock.reduce<Date | null>((m, s) => (!m || s.asOf > m ? s.asOf : m), null);
  // One line per drum and order: drums added up, earliest ready-by.
  const missing = [...Map.groupBy(need.missing.filter((m) => m.plant === plant), (m) => `${m.drumCode ?? m.drumSize}|${m.orders}`).values()].map((ms) => ({ ...ms[0], drums: ms.reduce((a, m) => a + m.drums, 0), readyBy: ms.map((m) => m.readyBy).sort()[0] }));
  return { plant, kind, rows, missing, issue: card.issues[plant], stockAsOf: asOf ? asOf.toISOString() : null, settings, backed: planBacked(open, toBuy) };
}

/** The requirement board of one plant for one kind of material (flanges unless said), with plan-backed / extra for the open requisitions of that material at both plants. */
export async function loadBoard(plant: DpPlant, today = plantToday(), state?: OrderState, kind: BoardKind = "flange"): Promise<Board> {
  return boardOf(await boardInputs(state), plant, today, kind);
}

/** Every board of a plant, read once: flanges, inner leggings, tie rods and plates. */
export async function loadBoards(plant: DpPlant, today = plantToday(), state?: OrderState): Promise<Board[]> {
  const inp = await boardInputs(state);
  return BOARDS.map((k) => boardOf(inp, plant, today, k));
}

/** A board's row of an item, whichever board it is on. */
export const boardRow = (boards: Board[], code: string) => boards.flatMap((x) => x.rows).find((r) => r.code === code);
/** Plan-backed or extra per open requisition, over every board; a requisition of a material with no board is not in it. */
export const backedOver = (boards: Board[]) => new Map(boards.flatMap((x) => [...x.backed]));

/** Requisitions of a plant for the table, newest first, with their stage, what is ordered and received, and plan-backed / extra for the open ones. */
export async function requisitionRows(plant: DpPlant) {
  const state = await loadOrderState();
  const [reqs, boards] = await Promise.all([db().dpRequisition.findMany({ where: { plant }, orderBy: { reqNo: "desc" } }), loadBoards(plant, undefined, state)]);
  const plan = backedOver(boards);
  return reqs.map((r) => {
    const p = reqProgress(state, r);
    const open = p.stage !== "Closed" && p.stage !== "Cancelled";
    const backed = plan.get(r.reqNo);
    const received = Math.round((r.delivered + p.received) * 1000) / 1000;
    return {
      reqNo: r.reqNo, date: day(r.date), requester: r.requester, item: r.itemText, itemCode: r.itemCode ?? "not matched", mcNo: r.mcNo, qty: r.qty, needBy: day(r.needBy), stage: p.stage, ordered: p.ordered || null, poNo: p.poNos.join(", ") || null,
      received, balance: Math.max(0, Math.round((r.qty - received) * 1000) / 1000),
      status: r.status ?? "(blank)", approval: r.approval ?? "Not approved", approvedBy: r.approvedBy, check: !open ? "–" : r.source === "auto" ? "Plan (system indent)" : backed === undefined ? (r.itemCode ? "No card need" : "Item not matched") : backed ? "Plan-backed" : "Extra", reason: r.reason, note: r.importNote, source: r.source, remarks: r.remarks, sheetNo: r.sheetRef,
    };
  });
}

/** An item a requisition can be raised for, with what is already there for it: stock, the plan's need, open requisitions. */
export type RaiseItem = { code: string; name: string; kind: string; unit: string; stock: number | null; otherStock: number | null; need: number | null; toArrange: number | null; open: { reqNo: number; balance: number; stage: string }[] };

/** The drum material items of the Raise requisition form, each with its stock, plan need and open requisitions (so nothing is asked for twice). */
export async function raiseItems(plant: DpPlant): Promise<RaiseItem[]> {
  const state = await loadOrderState();
  const [items, stock, board, reqs] = await Promise.all([
    db().dpItem.findMany({ where: { kind: { not: "other" } }, orderBy: [{ kind: "asc" }, { name: "asc" }] }),
    db().dpStock.findMany({ where: { source: "erp" } }),
    loadBoards(plant, undefined, state),
    db().dpRequisition.findMany({ where: { plant, itemCode: { not: null }, OR: [{ status: null }, { status: "PENDING" }], NOT: { approval: "CANCELLED" } }, orderBy: { reqNo: "asc" } }),
  ]);
  const qty = new Map(stock.map((x) => [`${x.plant}|${x.itemCode}`, x.qty]));
  const other: DpPlant = plant === "kgp" ? "dhulagori" : "kgp";
  const at = (p: DpPlant, code: string) => (stock.length ? Math.round((qty.get(`${p}|${code}`) ?? 0) * 100) / 100 : null);
  return items.map((i) => {
    const row = boardRow(board, i.code);
    const open = reqs.filter((r) => r.itemCode === i.code).map((r) => ({ r, p: reqProgress(state, r) })).filter((x) => x.p.stage !== "Closed").map(({ r, p }) => ({ reqNo: r.reqNo, balance: Math.max(0, Math.round((r.qty - r.delivered - p.received) * 1000) / 1000), stage: p.stage }));
    return { code: i.code, name: i.name, kind: i.kind, unit: i.unit, stock: at(plant, i.code), otherStock: at(other, i.code), need: row ? row.need : null, toArrange: row ? row.purchase : null, open };
  });
}

export const plantLabel = (p: DpPlant) => PLANT_NAME[p];
