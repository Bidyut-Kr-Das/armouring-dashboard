// Parts 10–15 of the Production Card (MD 12-Dec-26, templates "10_KGP_SFG_Transfer_template.html" … "15_KGP_FG_Transfer_
// template.html"): made with every Production Card No. n from the MD's templates. A value whose source is not connected
// yet prints blank (logic file: "no number, no text"); the card fills itself once the source is connected. Only source
// values, fixed-formula numbers and fixed labels – no written text. Pure: the caller passes what was read.
import type { PlanRow } from "../sheet.ts";
import type { Tables } from "../sources.ts";
import type { PartDefaults, Route } from "./defaults.ts";

export type PartHeader = {
  cardNo: number | null;
  issueDate: string; // yyyy-mm-dd
  rev: number;
  /** Club & Run data time as the cards print it ("12-Dec-26 18:40"); null = blank. */
  dataTime: string | null;
  d0: string;
  periodEnd: string | null;
  /** Review / withdrawn mark, printed across every page; null = none. */
  watermark: string | null;
};
export type PartInput = {
  header: PartHeader;
  defaults: PartDefaults;
  jobs: PlanRow[];
  /** The SFG pull the card was planned from (source snapshot); null when the issue has none. */
  tables: Pick<Tables, "sfgOrders" | "lines" | "drums"> | null;
  /** When that SFG pull was read, "dd-Mon-yy HH:mm"; null = blank. */
  sfgAt: string | null;
};

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dmy = (d: string | null | undefined) => (d ? `${d.slice(8, 10)}-${MON[+d.slice(5, 7) - 1]}-${d.slice(2, 4)}` : "");
export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const num = (n: number | null | undefined, dp = 2) => (n === null || n === undefined || !Number.isFinite(n) ? "" : n.toFixed(dp));

// The templates' own style sheet (identical in the six templates), plus the watermark of the other cards.
export const CSS = `@page{size:A4 landscape;margin:9mm}*{box-sizing:border-box}body{font-family:Roboto,Arial,sans-serif;color:#1b2430;font-size:11.5px;margin:0;background:#fff}
.page{position:relative;padding:4px 2px 10px}.pb{break-before:page;page-break-before:always}
.wm{position:absolute;top:42%;left:0;right:0;text-align:center;font-size:54px;font-weight:900;color:rgba(28,58,107,.07);transform:rotate(-12deg);pointer-events:none;z-index:0}
.topl{display:flex;justify-content:space-between;border-bottom:2px solid #1c3a6b;padding-bottom:4px;margin-bottom:6px;font-size:11px;color:#1c3a6b;font-weight:700}
.for{background:#1c3a6b;color:#fff;font-weight:900;font-size:15px;padding:5px 10px;margin-bottom:5px}
h1{font-size:21px;margin:2px 0;color:#1c3a6b}.sub{font-size:11.5px;color:#55606e;margin-bottom:5px}
.lab{display:inline-block;font-weight:800;font-size:12px;padding:3px 8px;color:#fff;background:#c2410c;margin:2px 0 6px}
.act{border:2px solid #c0392b;margin:4px 0 8px}.ah{background:#c0392b;color:#fff;font-weight:800;padding:4px 8px;font-size:12.5px}
table{width:100%;border-collapse:collapse;margin:3px 0 8px;position:relative;z-index:1}th{background:#1c3a6b;color:#fff;text-align:left;padding:4px 5px;font-size:10.5px}
td{border:1px solid #c9d2de;padding:3px 5px;vertical-align:top;height:20px}.act td{background:#fff5f2}thead{display:table-header-group}tr{break-inside:avoid}
.n{text-align:right}.t td{background:#dfe7f3;font-weight:900}h3{color:#1c3a6b;margin:8px 0 3px}
.src td:first-child{background:#dfe7f3;font-weight:700;width:230px}.who{color:#c0392b;font-weight:800}
.tiles{display:grid;grid-template-columns:repeat(7,1fr);gap:6px;margin:4px 0 6px}.tile{border:1px solid #c9d2de;padding:6px}
.tile .k{font-size:9.5px;color:#55606e;font-weight:700;text-transform:uppercase}.tile .v{font-size:16px;font-weight:900;color:#1c3a6b}.tile .s{font-size:9.5px;color:#55606e}
.red{color:#c0392b;font-weight:800}`;

type Action = [item: string, action: string, who: string, by: string];
const td = (v: unknown, cls = "") => `<td${cls ? ` class=${cls}` : ""}>${esc(v)}</td>`;
const ths = (cols: string[]) => `<thead><tr>${cols.map((c) => (c.startsWith(">") ? `<th class=n>${esc(c.slice(1))}</th>` : `<th>${esc(c)}</th>`)).join("")}</tr></thead>`;

/** A data table: header (">" = number column), rows, `blank` empty rows when there are none, optional total row. */
function table(cols: string[], rows: string[][], blank = 2, total?: string[]) {
  const n = cols.map((c) => c.startsWith(">"));
  const line = (r: string[]) => `<tr>${r.map((v, i) => td(v, n[i] ? "n" : "")).join("")}</tr>`;
  const body = rows.length ? rows.map(line) : Array.from({ length: blank }, () => line(cols.map(() => "")));
  const tot = total ? `<tr class=t>${total.map((v, i) => td(v, n[i] ? "n" : "")).join("")}</tr>` : "";
  return `<table>${ths(cols)}<tbody>${body.join("")}${tot}</tbody></table>`;
}
const sources = (rows: [string, string][]) => `<h3>Sources</h3><table class=src>${rows.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join("")}</table>`;

function page(h: PartHeader, part: string, no: number, of: number, forBar: string, title: string, label: string, actions: Action[], body: string, sub = "") {
  const top = `<div class=topl><span>${esc(part)} · Production Card No. ${esc(h.cardNo ?? "")} · Page ${no} of ${of}</span><span>Kharagpur · issued ${esc(dmy(h.issueDate))} · Rev ${esc(h.rev)} · Club &amp; Run data ${esc(h.dataTime ?? "")}</span></div>`;
  const act = `<div class=act><div class=ah>⚠ ACTION REQUIRED – who must act, and by when</div><table style="margin:0"><tr><th>#</th><th>Item</th><th>Action</th><th>Who</th><th>By when</th></tr>${actions.map(([i, a, w, b], k) => `<tr><td>${k + 1}</td><td><b>${esc(i)}</b></td><td>${esc(a)}</td><td class=who>${esc(w)}</td><td><b>${esc(b)}</b></td></tr>`).join("")}</table></div>`;
  return `${no > 1 ? "<div class=pb></div>" : ""}<div class=page>${h.watermark ? `<div class=wm>${esc(h.watermark)}</div>` : ""}${top}<div class=for>${esc(forBar)}</div><h1>${esc(title)}</h1>${sub ? `<div class=sub>${esc(sub)}</div>` : ""}<div class=lab>${esc(label)}</div>${act}${body}</div>`;
}
const doc = (title: string, pages: string[]) => `<!doctype html><html><head><meta charset=utf-8><title>${esc(title)}</title><style>${CSS}</style></head><body>${pages.join("")}</body></html>`;
const period = (h: PartHeader) => `${dmy(h.d0)} to ${dmy(h.periodEnd ?? h.d0)}`;

/** The route of a move between two machines of the card, by the route table (prefix match on the machine name). */
export function routeOf(routes: Route[], from: string, to: string): Route | null {
  const hit = (list: string[], m: string) => list.some((p) => m.toLowerCase().startsWith(p.toLowerCase()));
  return routes.find((r) => hit(r.fromMachines, from) && hit(r.toMachines, to)) ?? null;
}

export type Move = { day: string; from: string; to: string; prodOrder: string; what: string; qty: number; unit: string; drums: number | null; handling: string };

/** Part 10 planned moves: every card job fed from another machine's job (feed check). Drums stay blank until the take-up drum length is connected. */
export function plannedMoves(jobs: PlanRow[], routes: Route[]): Move[] {
  const out: Move[] = [];
  for (const j of jobs)
    for (const f of j.feeds ?? []) {
      if (f.source !== "MACHINE" && f.source !== "STOCK_MACHINE") continue;
      if (!f.fromMachine || f.fromMachine === j.machine) continue;
      out.push({ day: j.day, from: f.fromMachine, to: j.machine, prodOrder: j.prodOrder, what: [j.partyCable, j.process].filter(Boolean).join(" · "), qty: j.qty, unit: j.unit, drums: null, handling: routeOf(routes, f.fromMachine, j.machine)?.handling ?? "" });
    }
  return out.sort((a, b) => a.day.localeCompare(b.day) || a.from.localeCompare(b.from));
}

function part10(x: PartInput) {
  const h = x.header;
  const who = x.defaults.inCharge ?? "";
  const forBar = `For: SFG transfer in-charge ${who} | Hydra · forklift team`;
  const moves = plannedMoves(x.jobs, x.defaults.routes);
  const routeRows = x.defaults.routes.map((r) => [r.from, r.to, r.handling, "", "", ""]);
  const p1 = page(h, "SFG Transfer (Machine to Machine)", 1, 2, forBar, "SFG transfer – route summary", "FOR ACTION – SFG transfer in-charge",
    [["Drum moves", "Move as per page 2 · tick Done", who, "Daily"], ["Hydra / forklift", "Keep available as per route", who, "Daily"], ["In-charge name", "Assign", "MD", ""]],
    table(["From", "To", "Handling", ">Planned drums / day (avg)", ">Last 10 days drums / day (SFG)", ">Peak day drums"], routeRows, 0, ["Total", "", "", "", "", ""]) +
      sources([["Planned moves", "Production card job list: job on machine A feeds job on machine B (feed check)"], ["Drum length per stage", "SFG dashboard take-up drum length / RM Requirement sheet for FG"], ["Last 10 days", "SFG dashboard stock movement (M2M) · never Grid"], ["Handling", "Route rule MD 29-Nov-26 (fixed table)"]]),
    `${period(h)} · drums = planned qty (m) ÷ drum length (m) per order`);
  const rows = moves.map((m) => [dmy(m.day), m.from, m.to, m.prodOrder, m.what, num(m.qty), m.drums === null ? "" : String(m.drums), m.handling, ""]);
  const p2 = page(h, "SFG Transfer (Machine to Machine)", 2, 2, forBar, "SFG transfer – date-wise drum moves", "FOR ACTION – SFG transfer in-charge",
    [["Drum moves", "Move · tick Done", who, "Each date"]],
    table(["Date", "From machine", "To machine", "Production order", "Party · cable · stage", ">Qty (km / core km)", ">Drums", "Handling", "Done"], rows, 5));
  return doc("SFG Transfer", [p1, p2]);
}

function part11(x: PartInput) {
  const h = x.header;
  const forBar = "For: MD | Rule owners";
  const p1 = page(h, "KGP Control Tower", 1, 2, forBar, "Control Tower –  · shift ", "FOR ACTION – rule owners",
    [["Open exceptions", "Fix within 4 h", "Rule owner", ""], ["Escalated", "Decide", "MD", ""]],
    `<h3>Men and machines</h3>${table([">Attendance (punch)", ">Allocated to machines", ">Machines allocated", ">Machines produced", ">Men present · not on any machine"], [], 1)}` +
      table(["Machine", "Card plan (Y/N)", ">Men planned", ">Men allocated (ERP)", "Produced in shift (SFG)", ">Qty produced", "Code"], [], 2) +
      `<div class=sub>Code: OK · No production · Not on card · Men short · Men extra</div>`);
  const p2 = page(h, "KGP Control Tower", 2, 2, forBar, "Control Tower – rules and exception log", "FOR ACTION – rule owners",
    [["Exception log", "Close · action · reason", "Rule owner", "4 h from alert"]],
    table(["Rule", "Rule group", "Owner", ">Escalation h", ">Open today", ">Escalated"], x.defaults.controlRules.map((r) => [r.rule, r.group, r.owner, String(r.escalationH), "", ""])) +
      table(["Rule", "Date · time", "Man / machine / order", "Owner", "Alert time", "Escalation time", "Action taken", "Reason code", "Closed", "Escalated"], [], 2) +
      sources([["Rules list", "Sheet KGP Control Tower – Rules List"], ["Exception log", "Sheet KGP Control Tower – Exception Log"], ["Attendance", "Punch data (not ERP)"], ["Allocation", "ERP labour allocation"], ["Production", "SFG dashboard"], ["Plan", "Current Production Card No. folder"]]));
  return doc("KGP Control Tower", [p1, p2]);
}

function part12(x: PartInput) {
  const h = x.header;
  const by = x.defaults.instructedBy.map((n) => n ?? "").join(" · ");
  const p1 = page(h, "Rewinding 22 / 23", 1, 1, `For: Rewinding 22 / 23 operators | Instruction: ${by}`, `Rewinding – instruction slips · ${period(h)}`, "FOR ACTION – Rewinding 22 / 23 · shift supervisors",
    [["Slip without sheet entry", "Do not take material", "Shift supervisor", "Before start"], ["4th instruction-giver", "Name", "MD", ""]],
    table(["Machine", ">Slips", ">Drums", ">Length m", ">Done", ">Pending"], [["Rewinding 22", "", "", "", "", ""], ["Rewinding 23", "", "", "", "", ""]]) +
      table(["Slip no.", "Date", "Machine", "Production order", "Drum no.", ">Length m", "Purpose code", "Instructed by", ">Rewound m", "Done"], [], 2, ["Total", "", "", "", "", "", "", "", "", ""]) +
      `<div class=sub>Purpose code: ${esc(x.defaults.purposeCodes.join(" · "))}</div>` +
      sources([["Slips", "Sheet KGP Rewinding Instruction Slip – Rewinding 22 / 23"], ["Rewound m", "SFG dashboard production entry"]]));
  return doc("Rewinding", [p1]);
}

/** Part 13 planned kg per material: card job list × BOM (the kg each job line carries). */
export function plannedKg(jobs: PlanRow[]) {
  const by = new Map<string, number>();
  for (const j of jobs) for (const m of j.materials ?? []) by.set(m.material, (by.get(m.material) ?? 0) + (m.kg || 0));
  return [...by].filter(([, kg]) => kg > 0).sort((a, b) => b[1] - a[1]);
}

function part13(x: PartInput) {
  const h = x.header;
  const lim = x.defaults.consumptionLimitPct;
  const mats = plannedKg(x.jobs);
  const rows = mats.map(([m, kg]) => [m, "", num(kg, 0), "", "", "", "", "", "", ""]);
  const total = mats.reduce((a, [, kg]) => a + kg, 0);
  const p1 = page(h, "Consumption", 1, 1, "For: Top management | Stores · Mukesh Sharma", `Raw material consumption – plan vs actual · ${period(h)}`, "FOR ACTION – Mukesh · RM store",
    [["Difference above limit", "Check · reason code", "Mukesh", ""], ["Issue vs consumption gap", "Reconcile", "RM store", ""]],
    table(["Material", "Code", ">Planned kg (card × BOM)", ">Issued kg (store)", ">Consumed kg (ERP PROD)", ">Produced qty", ">kg / km actual", ">kg / km BOM", ">Difference %", "Code"], rows, 2, ["Total", "", mats.length ? num(total, 0) : "", "", "", "", "", "", "", ""]) +
      `<h3>Order-wise (materials with difference)</h3>` +
      table(["Production order", "Machine", "Material", ">Produced km", ">BOM kg", ">Actual kg", ">Difference kg", "Code"], [], 2) +
      `<div class=sub>Code: OK · Over · Under · No issue entry</div>` +
      sources([["Planned", "Production card job list × ERP BOM"], ["Issued", "RM issue (daily issue plan Done)"], ["Consumed / produced", "SFG dashboard stock movement (PROD) · production entries"], ["Limit %", lim === null ? "" : `${lim} %`]]));
  return doc("Consumption", [p1]);
}

export type Unapproved = { prodOrder: string; date: string; mc: string; party: string; item: string; lines: number; condQty: number | null; condBal: number | null; insBal: number | null; fgQty: number | null; fgBal: number | null; days: number | null };

const stageKind = (s: string) => (/cond|draw|strand|bunch/i.test(s) ? "cond" : /insul|core/i.test(s) ? "ins" : /fg|finish|sheath|armour|pack/i.test(s) ? "fg" : "");

/** Part 14: Kharagpur production orders (P7 series) not approved in SFG, with their balances by stage. */
export function unapprovedOrders(t: PartInput["tables"], today: string): Unapproved[] {
  if (!t) return [];
  const sum = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) : null);
  return t.sfgOrders
    .filter((o) => o.prodOrder.startsWith("P7") && !/^yes$/i.test(o.approved ?? ""))
    .map((o) => {
      const ls = t.lines.filter((l) => l.prodOrder === o.prodOrder);
      const of = (k: string) => ls.filter((l) => stageKind(l.stage) === k);
      const date = o.orderDate ? new Date(o.orderDate).toISOString().slice(0, 10) : "";
      return {
        prodOrder: o.prodOrder, date, mc: o.mcNo ?? "", party: o.party ?? "", item: o.fgItem ?? "", lines: ls.length,
        condQty: sum(of("cond").map((l) => l.netQty)), condBal: sum(of("cond").map((l) => l.balance)), insBal: sum(of("ins").map((l) => l.balance)),
        fgQty: sum(of("fg").map((l) => l.netQty)), fgBal: sum(of("fg").map((l) => l.balance)),
        days: date ? Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000) : null,
      };
    })
    .sort((a, b) => a.prodOrder.localeCompare(b.prodOrder));
}

function part14(x: PartInput) {
  const h = x.header;
  const list = unapprovedOrders(x.tables, h.issueDate);
  const tot = (k: keyof Unapproved) => (list.length ? list.reduce((a, u) => a + ((u[k] as number | null) ?? 0), 0) : null);
  const tile = (k: string, v: string, s: string) => `<div class=tile><div class=k>${esc(k)}</div><div class=v>${esc(v)}</div><div class=s>${esc(s)}</div></div>`;
  const tiles = x.tables
    ? `<div class=tiles style="grid-template-columns:repeat(4,1fr)">${tile("Unapproved orders", String(list.length), "Kharagpur · P7 series")}${tile("Conductor balance", num(tot("condBal")), "km")}${tile("Insulation balance", num(tot("insBal")), "core km")}${tile("FG balance", num(tot("fgBal")), "cable km")}</div>`
    : "";
  const rows = list.map((u, i) => [String(i + 1), u.prodOrder, dmy(u.date), u.mc, u.party, u.item, String(u.lines), num(u.condQty), num(u.condBal), num(u.insBal), num(u.fgQty), num(u.fgBal), u.days === null ? "" : String(u.days), "UNAPPROVED"]);
  const p1 = page(h, "Unapproved Orders List", 1, 1, "For: MD", "Unapproved Orders List", `Part 14 · ${x.tables ? `${list.length} orders` : ""}`,
    [["Unapproved orders", "Approve / hold in ERP", "MD", ""]],
    tiles +
      table(["#", "Production order", "PO date", "MC no.", "Party", "Item", ">SFG lines", ">Conductor qty (km)", ">Conductor balance (km)", ">Insulation balance (core km)", ">FG qty (km)", ">FG balance (km)", ">Days since issue", "Status (SFG)"], rows, 2,
        ["", "Total", list.length ? `${list.length} orders` : "", "", "", "", list.length ? String(tot("lines")) : "", num(tot("condQty")), num(tot("condBal")), num(tot("insBal")), num(tot("fgQty")), num(tot("fgBal")), "", ""]) +
      `<table class=src><tr><td>Source</td><td>SFG dashboard · LINES_ALL · ${esc(x.sfgAt ?? "")}</td></tr><tr><td>Filter</td><td>PORD_NO series P7 · APPROVE_STATUS not APPROVED · Club &amp; Run takes only approved orders</td></tr><tr><td>Balance</td><td>SFG net order qty − production done · per SFG line · summed by stage</td></tr></table>`,
    "Kharagpur production orders · SFG status UNAPPROVED · not in the production plan");
  return doc("Unapproved Orders List", [p1]);
}

function part15(x: PartInput) {
  const h = x.header;
  const who = x.defaults.inCharge ?? "";
  const max = x.defaults.fgForkliftMaxInch;
  const p1 = page(h, "FG Transfer", 1, 1, `For: FG yard · SFG transfer in-charge ${who} | Dispatch`, `Finished goods transfer to FG yard · ${period(h)}`, "FOR ACTION – SFG transfer in-charge · FG yard",
    [["FG drums", "Move to FG yard · tick Done", who, "Each date"], ["Drum not in RM sheet", "Fill drum size", "Samrat", ""]],
    table(["Handling", "Rule", ">Drums"], [["Forklift", `Drum up to ${max} inch · Skip 8 ACSR 48 inch`, ""], ["Hydra", `Drum above ${max} inch`, ""]]) +
      table(["Date", "From machine", "Production order", "Party · item", "Drum no.", "Drum size (RM sheet)", ">Length m", "Handling", "FG yard location", "Done"], [], 2, ["Total", "", "", "", "", "", "", "", "", ""]) +
      sources([["Drums", "SFG dashboard FG production entry (last stage)"], ["Drum size", "RAW MATERIALS REQUIREMENT sheet only"], ["Handling", "Route rule MD 29-Nov-26"]]));
  return doc("FG Transfer", [p1]);
}

/** Part `no` (10–15) as its template HTML. */
export function renderPart(no: number, x: PartInput): string {
  if (no === 10) return part10(x);
  if (no === 11) return part11(x);
  if (no === 12) return part12(x);
  if (no === 13) return part13(x);
  if (no === 14) return part14(x);
  if (no === 15) return part15(x);
  throw new Error(`Part ${no} is not one of Parts 10 to 15`);
}
