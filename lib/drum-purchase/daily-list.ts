// The purchase person's list, once a day (guide of 23-Dec-26, section 10 step 6): what waits for someone in drum
// purchase, in four parts: requisitions not approved, approved ones not ordered, orders with no PO number, and orders
// past their promised date. It goes by mail and WhatsApp (lib/escalation/send.ts: as the switch on Masters > Escalation
// matrix allows) to the app users named in the drum purchase settings (dailyListTo), with the morning's escalation
// reminders (GET /api/jobs/escalation-reminder). A day with nothing to list sends nothing. Pure, except sendDailyList.
import type { Notice } from "../escalation/notify.ts";
import { dmy } from "./flag-mail.ts";

const PLANT = { kgp: "Kharagpur", dhulagori: "Poly Park" } as const;
type Plant = keyof typeof PLANT;
const q = (n: number) => String(Math.round(n * 1000) / 1000);
const SIGN = "Regards,\nBusinessflow Dashboard (automatic message)\nLaser Power & Infra Limited";
/** A WhatsApp message lists this many lines of a part; the rest are on the page. */
const TEXT_LINES = 5;

export type DailyIn = {
  /** Requisitions waiting for approval. */
  notApproved: { reqNo: number; plant: Plant; item: string; qty: number; unit: string; raised: string | null }[];
  /** Approved requisitions with quantity still to order (Orders to place), most urgent first. */
  notOrdered: { reqNo: number; plant: Plant; item: string; toOrder: number; unit: string; orderBy: string | null; urgency: string }[];
  /** Order lines whose order has no PO number yet. */
  poAwaited: { orderNo: string; vendor: string; item: string; qty: number; unit: string; orderedOn: string }[];
  /** Open order lines past their promised date. */
  late: { orderNo: string; poNo: string | null; vendor: string; item: string; balance: number; unit: string; promised: string; daysLate: number }[];
};

/** The day's list for one person; null when nothing waits. */
export function dailyNotice(to: string, today: string, d: DailyIn, site: string): Notice | null {
  const parts = [
    { title: "Not approved", short: "not approved", page: [...new Set(d.notApproved.map((r) => r.plant))].map((pl) => `${site}/${pl}/drum-purchase/requisitions`).join(" , "), lines: d.notApproved.map((r) => `Req ${r.reqNo} · ${PLANT[r.plant]} · ${q(r.qty)} ${r.unit} ${r.item}${r.raised ? ` · raised ${dmy(r.raised)}` : ""}`) },
    { title: "Approved, not ordered", short: "not ordered", page: `${site}/purchase/packing-material/drum/to-order`, lines: d.notOrdered.map((r) => `Req ${r.reqNo} · ${PLANT[r.plant]} · ${q(r.toOrder)} ${r.unit} ${r.item} · ${r.orderBy ? `order by ${dmy(r.orderBy)} (${r.urgency})` : "no date to order by"}`) },
    { title: "PO awaited", short: "PO awaited", page: `${site}/purchase/packing-material/drum?tab=awaited`, lines: d.poAwaited.map((l) => `${l.orderNo} · ${l.vendor} · ${q(l.qty)} ${l.unit} ${l.item} · ordered ${dmy(l.orderedOn)}`) },
    { title: "Late", short: "late", page: `${site}/purchase/packing-material/drum?tab=open`, lines: d.late.map((l) => `${l.orderNo}${l.poNo ? ` · PO ${l.poNo}` : ""} · ${l.vendor} · ${q(l.balance)} ${l.unit} ${l.item} still to come · promised ${dmy(l.promised)}, ${l.daysLate} days late`) },
  ].filter((p) => p.lines.length);
  if (!parts.length) return null;
  const counts = parts.map((p) => `${p.lines.length} ${p.short}`).join(", ");
  return {
    ref: `drum-daily-${today}`,
    subject: `Drum purchase today, ${dmy(today)}: ${counts}`,
    body: [`Dear ${to},`, `Drum purchase, what waits today (${dmy(today)}):`, ...parts.map((p) => `${p.title} (${p.lines.length}) – ${p.page}\n${p.lines.map((l) => `- ${l}`).join("\n")}`), SIGN].join("\n\n"),
    text: [`*Drum purchase today, ${dmy(today)}*`, ...parts.flatMap((p) => [`*${p.title}: ${p.lines.length}*`, ...p.lines.slice(0, TEXT_LINES), ...(p.lines.length > TEXT_LINES ? [`and ${p.lines.length - TEXT_LINES} more`] : [])]), `${site}/purchase/packing-material/drum/to-order`].join("\n"),
  };
}

/** What waits today, read from the app. */
export async function loadDaily(today: string): Promise<DailyIn> {
  const { dbFor } = await import("../db.ts");
  const { loadOrderLines, loadToOrder } = await import("./orders-load.ts");
  const db = dbFor("kgp");
  const [waiting, toOrder, lines, items] = await Promise.all([
    db.dpRequisition.findMany({ where: { approval: null, OR: [{ status: null }, { status: "PENDING" }] }, orderBy: { reqNo: "asc" } }),
    loadToOrder(today),
    loadOrderLines(today),
    db.dpItem.findMany({ select: { code: true, name: true, unit: true } }),
  ]);
  const item = new Map(items.map((i) => [i.code, i]));
  return {
    notApproved: waiting.map((r) => ({ reqNo: r.reqNo, plant: r.plant as Plant, item: (r.itemCode && item.get(r.itemCode)?.name) || r.itemText, qty: r.qty, unit: (r.itemCode && item.get(r.itemCode)?.unit) || "", raised: r.date ? r.date.toISOString().slice(0, 10) : null })),
    notOrdered: toOrder.rows.map((r) => ({ reqNo: r.reqNo, plant: r.plant, item: r.item, toOrder: r.toOrder, unit: r.unit, orderBy: r.orderBy, urgency: r.urgency })),
    poAwaited: lines.filter((l) => l.status === "PO awaited").map((l) => ({ orderNo: l.orderNo, vendor: l.vendor, item: l.item, qty: l.ordered, unit: l.unit, orderedOn: l.orderedOn })),
    late: lines.filter((l) => l.status === "Open" && l.daysLate && l.promised).map((l) => ({ orderNo: l.orderNo, poNo: l.poNo, vendor: l.vendor, item: l.item, balance: l.balance, unit: l.unit, promised: l.promised!, daysLate: l.daysLate! })).sort((a, b) => b.daysLate - a.daysLate),
  };
}

/**
 * Sends the day's list to each person of the settings' dailyListTo: once a day per person (kept in dp_changes; a day
 * counts only when something went, so a switched-off day sends when it is switched on). `dryRun`: the list that would
 * go, nothing sent or recorded.
 */
export async function sendDailyList({ today, dryRun = false }: { today?: string; dryRun?: boolean } = {}) {
  const { dbFor } = await import("../db.ts");
  const { plantToday } = await import("../club/load.ts");
  const { dpSettings } = await import("./data.ts");
  const { notifyPerson, siteUrl } = await import("../escalation/send.ts");
  const day = today ?? plantToday();
  const db = dbFor("kgp");
  const to = (await dpSettings()).dailyListTo;
  if (!to.length) return [{ to: "–", result: "Nobody is set for the daily list (Drum purchase, Masters, Settings)" }];
  const d = await loadDaily(day);
  const counts = { notApproved: d.notApproved.length, notOrdered: d.notOrdered.length, poAwaited: d.poAwaited.length, late: d.late.length };
  const [users, sent] = await Promise.all([
    db.user.findMany({ where: { email: { in: to, mode: "insensitive" } }, select: { id: true, name: true, email: true } }),
    db.dpChange.findMany({ where: { tbl: "daily_list", field: "sent", key: { startsWith: `${day}|` } }, select: { key: true } }),
  ]);
  const done = new Set(sent.map((r) => r.key));
  const out: { to: string; result: string; counts?: typeof counts; notice?: Notice }[] = [];
  for (const email of to) {
    const u = users.find((x) => x.email.toLowerCase() === email.toLowerCase());
    const name = u?.name?.trim() || email;
    const notice = dailyNotice(name, day, d, siteUrl());
    const key = `${day}|${email.toLowerCase()}`;
    if (!notice) out.push({ to: email, result: "Nothing waits today: not sent", counts });
    else if (dryRun) out.push({ to: email, result: done.has(key) ? "already sent today" : u ? "would be sent" : "not an app user: would not be sent", counts, notice });
    else if (done.has(key)) out.push({ to: email, result: "already sent today", counts });
    else {
      const r = await notifyPerson({ to: name, userId: u?.id ?? null }, notice);
      if (r.sent.length) await db.dpChange.create({ data: { by: "daily drum purchase list", tbl: "daily_list", key, field: "sent", oldValue: null, newValue: `${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(", ")}: ${r.said}` } });
      out.push({ to: email, result: r.said, counts });
    }
  }
  return out;
}
