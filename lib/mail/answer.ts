// Answers to client mails from the order data (Puja, 23-Dec-26: "mails with queries which can be responded from the
// database or the repositories to be addressed"). Pure: app/api/jobs/mail-answer reads the tables and passes them in.
//
// What a client may be told (Puja's rules): what is dispatched, what is offered or inspected, and a tentative date from
// the plan with "official schedule will follow". Never a shortage, a delay reason, stock figures or a supplier: those go
// to Puja only, in `forPuja`. Nothing is sent from here; the reply is a draft she sends herself.
import { matchKey } from "../factory/stages.ts";
import { poNumber } from "./match.ts";

export type Ask = "status" | "date" | "dispatch" | "documents";
export type AskedMail = { id: string; from: string; subject: string; text: string };
export type AnswerItem = {
  contractNo: string; party: string | null; poNo: string | null; item: string; um: string | null; ordered: number; toSupply: number;
  status: string; nextCall: string | null; ready: string; readyNote: string;
};
export type AnswerBill = { billNo: string; billDate: Date | null; contractNo: string; itemName: string | null; qty: number | null; um: string | null; transporter: string | null; lrNo: string | null; truckNo: string | null };
export type AnswerDoc = { orderKey: string; mailDate: string | null; docType: string | null; fileName: string | null; sender: string | null; link: string | null; driveLink: string | null };
export type Answer = { id: string; contracts: string[]; party: string | null; asks: Ask[]; forPuja: string[]; docs: { name: string; url: string }[]; reply: string | null; why: string | null };

const OWN = /@(laserpowerinfra\.com|gmdalui\.co\.in|uicwires\.com|ceebuildcompany\.com)$/;
const PUBLIC = /@(gmail|yahoo|outlook|hotmail|rediffmail|icloud|live)\./;
const ADDRESS = /[\w.+-]+@[\w.-]+\.\w+/;
export const addressIn = (s: string | null | undefined) => (s ?? "").match(ADDRESS)?.[0].toLowerCase() ?? null;

/** The newest part of a mail: quoted history is cut, a forwarded mail is kept. */
export const newest = (subject: string, text: string) => (/^\s*(fwd?|fw)\s*:/i.test(subject) ? text : text.split(/\n\s*>|\nOn .{5,120}wrote:|\nFrom: |-----Original Message/i)[0]);

/** What the mail asks for. Empty = nothing this data can answer. */
export function asksOf(subject: string, text: string): Ask[] {
  const t = `${subject}\n${newest(subject, text)}`.toLowerCase();
  // PV claims, proforma invoices and bills are worked out by accounts, not read from the order.
  if (/\b(pv|price variation|ieema|proforma)\b/.test(t)) return [];
  // An order, a price or a complaint is not a status question, whatever else it says.
  if (/\b(discount|revised? (rates?|price|quotation|offer)|negotiat\w+|complaint|defect\w*|rejected|penalty|liquidated)\b/.test(t)) return [];
  const asks: Ask[] = [];
  const asking = /\?|\b(please|pls|kindly|request(ed|ing)?|share|provide|send|update|confirm|inform|when|status|awaiting|awaited|pending|expedite|urgent(ly)?)\b/.test(t);
  if (!asking) return [];
  if (/\b(status|progress|update on)\b/.test(t)) asks.push("status");
  if (/\b(delivery|dispatch|despatch|supply|inspection|readiness)\b.{0,40}\b(date|schedule|plan|programme|when)\b|\bwhen\b.{0,60}\b(deliver\w*|dispatch\w*|despatch\w*|ready|inspect\w*|supply|supplied)\b|\b(expedite|tentative date|delivery schedule|pending (supply|quantity|qty|material))\b/.test(t)) asks.push("date");
  if (/\b(lr|lorry|vehicle|truck|driver|transporter|tracking|e-?way)\b.{0,30}\b(no|number|copy|detail\w*|bill|status)\b|\b(dispatch|despatch) (detail\w*|document\w*)\b/.test(t)) asks.push("dispatch");
  if (/\b(invoices?|test (certificate|report)s?|inspection (certificate|report)s?|warranty|guarantee|gtp|drawing|qap|packing list|mtc|dispatch documents?|lr copy|certificates?)\b/.test(t) && /\b(share|provide|send|submit|missing|copy|copies|require[ds]?|forward)\b/.test(t)) asks.push("documents");
  return asks;
}

const tokens = (s: string) => new Set((s.toUpperCase().match(/[A-Z0-9][A-Z0-9/\\_-]{4,}/g) ?? []).map(matchKey).filter((k) => k.length >= 6 && /\d{4,}/.test(k)));

/** Contracts a mail names by contract no., PO no. or invoice no. The subject and newest part first; the quoted history only when they name none. */
export function contractsIn(mail: Pick<AskedMail, "subject" | "text">, items: Pick<AnswerItem, "contractNo" | "poNo">[], bills: Pick<AnswerBill, "billNo" | "contractNo">[]): { contracts: string[]; bills: string[] } {
  for (const text of [`${mail.subject}\n${newest(mail.subject, mail.text)}`, mail.text]) {
    const has = tokens(text);
    if (!has.size) continue;
    const named = [...new Set(bills.filter((b) => has.has(matchKey(b.billNo))).map((b) => b.billNo))];
    const hit = new Set(bills.filter((b) => named.includes(b.billNo)).map((b) => b.contractNo));
    for (const i of items) if (has.has(matchKey(i.contractNo)) || (i.poNo && matchKey(poNumber(i.poNo)).length >= 6 && has.has(matchKey(poNumber(i.poNo))))) hit.add(i.contractNo);
    if (hit.size) return { contracts: [...hit], bills: named };
  }
  return { contracts: [], bills: [] };
}

/** The sender is known on the order: same address, or same company domain (never for public mail hosts). */
export function knownSender(from: string, known: (string | null)[]): boolean {
  const f = addressIn(from);
  if (!f) return false;
  const domain = f.slice(f.indexOf("@"));
  return known.some((k) => { const a = addressIn(k); return !!a && !OWN.test(a) && (a === f || (!PUBLIC.test(f) && a.endsWith(domain))); });
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso: string) => `${iso.slice(8, 10)}-${MON[Number(iso.slice(5, 7)) - 1]}-${iso.slice(0, 4)}`;
const num = (n: number | null) => (n === null ? "-" : String(Math.round(n * 1000) / 1000));

/** Status words a client may read. */
const FOR_CLIENT: Record<string, string> = {
  Supplied: "supplied in full",
  "Inspected, DI pending": "inspected; dispatch instruction awaited",
  "Offered for inspection": "offered for inspection",
};
/** A date is quoted only when the plan holds it: in the future, and not known to be late or short. */
const planDate = (i: AnswerItem, today: string) => (i.nextCall && i.nextCall >= today && ["Offered", "In stock", "Ready by call"].includes(i.ready) ? i.nextCall : null);

export function answerMail(mail: AskedMail, items: AnswerItem[], bills: AnswerBill[], docs: AnswerDoc[], known: (string | null)[], today: string): Answer {
  const none = (why: string): Answer => ({ id: mail.id, contracts: [], party: null, asks: [], forPuja: [], docs: [], reply: null, why });
  const asks = asksOf(mail.subject, mail.text);
  if (!asks.length) return none("nothing asked that the order data answers");
  const found = contractsIn(mail, items, bills);
  if (!found.contracts.length) return none("no PO, contract or invoice no. of an open order in the mail");
  const mine = items.filter((i) => found.contracts.includes(i.contractNo));
  const parties = [...new Set(mine.map((i) => i.party).filter((p): p is string => !!p))];
  if (parties.length > 1) return none("the numbers in the mail belong to more than one client");
  const ownBills = bills.filter((b) => found.contracts.includes(b.contractNo) && (!found.bills.length || found.bills.includes(b.billNo))).sort((a, b) => (b.billDate?.getTime() ?? 0) - (a.billDate?.getTime() ?? 0));
  const keys = new Set([...found.contracts, ...mine.map((i) => i.poNo).filter((p): p is string => !!p).flatMap((p) => [p, poNumber(p)]), ...ownBills.map((b) => b.billNo)].map(matchKey));
  const files = asks.includes("documents") ? docs.filter((d) => keys.has(matchKey(d.orderKey)) && (d.driveLink ?? d.link)) : [];

  const forPuja = mine.map((i) => `${i.item}: ordered ${num(i.ordered)} ${i.um ?? ""}, balance ${num(i.toSupply)}. ${i.status}. ${i.readyNote}`.replace(/\s+/g, " "));
  if (ownBills.length) forPuja.push(`Last invoice ${ownBills[0].billNo}${ownBills[0].billDate ? ` of ${day(ownBills[0].billDate.toISOString())}` : ""}`);
  const out: Answer = {
    id: mail.id, contracts: found.contracts, party: parties[0] ?? null, asks, forPuja,
    docs: [...new Map(files.map((d) => [(d.driveLink ?? d.link)!, { name: [d.docType, d.fileName].filter(Boolean).join(": ") || "document", url: (d.driveLink ?? d.link)! }])).values()].slice(0, 5),
    reply: null, why: null,
  };
  const from = addressIn(mail.from) ?? "";
  if (OWN.test(from)) return { ...out, why: "staff mail: facts only, no reply drafted" };
  if (!knownSender(mail.from, known)) return { ...out, why: "this sender is not on the order's earlier mails: facts only, no reply drafted" };

  const lines: string[] = [];
  if (asks.includes("status") || asks.includes("date")) {
    for (const i of mine) {
      const at = planDate(i, today);
      const state = i.toSupply <= 0.001 ? FOR_CLIENT.Supplied : `${num(Math.max(0, i.ordered - i.toSupply))} ${i.um ?? ""} supplied, balance ${num(i.toSupply)} ${i.um ?? ""}${FOR_CLIENT[i.status] ? ` (${FOR_CLIENT[i.status]})` : ""}${at ? `; tentative inspection date ${day(at)}` : ""}`;
      lines.push(`- ${i.item}: ${state}`.replace(/\s+/g, " "));
    }
    const open = mine.filter((i) => i.toSupply > 0.001);
    if (open.some((i) => planDate(i, today))) lines.push("", "The date above is tentative; our official schedule will follow.");
    if (asks.includes("date") && open.some((i) => !planDate(i, today))) {
      out.forPuja.push("No firm date in the plan for some items: add a date to the draft before sending.");
      lines.push("", "The schedule for the balance quantity will be shared separately.");
    }
  }
  const shown = asks.includes("dispatch") || found.bills.length ? ownBills.slice(0, 10) : [];
  if (shown.length) {
    lines.push(...(lines.length ? [""] : []), "Dispatch details:");
    for (const b of shown) lines.push(`- Invoice ${b.billNo}${b.billDate ? ` dated ${day(b.billDate.toISOString())}` : ""}: ${b.itemName ?? ""} ${num(b.qty)} ${b.um ?? ""}${b.transporter ? `, ${b.transporter}` : ""}${b.lrNo ? `, LR ${b.lrNo}` : ""}${b.truckNo ? `, vehicle ${b.truckNo}` : ""}`.replace(/\s+/g, " "));
  }
  if (asks.includes("documents")) {
    if (out.docs.length) {
      lines.push(...(lines.length ? [""] : []), "Please find attached the documents requested.");
      out.forPuja.push("Attach the documents to the draft before sending; check they are the ones asked for.");
    } else out.forPuja.push("The documents asked for are not filed against this order.");
  }
  if (!lines.length) return { ...out, why: "no client answer in the data" };
  const po = [...new Set(mine.map((i) => i.poNo).filter((p): p is string => !!p).map(poNumber))].join(", ");
  out.reply = ["Dear Sir/Madam,", "", `With reference to your mail${po ? ` on PO no. ${po}` : ""}:`, "", ...lines, "", "Regards,", "Ms. Puja Agarwal", "GM – R&D and Operations", "Laser Power & Infra Limited"].join("\n");
  return out;
}
