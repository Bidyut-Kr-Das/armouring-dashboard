// Dispatch notice to the client (user, 18-Dec-26): once a DI's material is invoiced, the client gets one mail per
// PO and invoice date saying which invoice numbers were made that day and when and how the material was dispatched
// (transporter, LR no. and date, truck, destination). Built from the invoice lines of the "LASER MFG SALE BILL" sheet
// (SaleBillLine, lib/sales/sale-bills.ts), which follow the DI in the chain MC -> offer -> inspection -> DI -> invoice.
//
// Switched on by Puja on 21-Dec-26: with no stored setting dispatch_notice, sending is on for invoices dated from
// SWITCHED_ON_FROM; the Dispatch intimation On / Off switch on Connectors > Sync jobs stops it. A stored setting still
// governs ({ enabled: false } turns it off). A client gets mail only at the addresses set for its party or PO in that
// setting, or the enquiry mail of the contract's quotation. Each invoice is noticed once
// (table dispatch_notice); a mail that fails is tried again on the next run.
//
// The chain is joined per invoice (user, 18-Dec-26: link logistics pre-planning, the rate-chart / delivery data and supply history):
//   invoice (sale bill sheet: contract, FO, LR, truck)
//   -> delivery row of the transporter delivery sheet (Delivery: DI no., driver contact, delivered or not), by invoice no.
//   -> freight auction (FdLoad -> FdAllotment -> FdFo -> FdTruck: driver mobile), by FO no. and truck no., when the delivery
//      sheet has no driver contact.
// shortcut: mail only; the WhatsApp copy to the client comes next.

export const NOTICE_SETTING = "dispatch_notice";

export type NoticeSetting = {
  enabled: boolean;
  /** Invoices dated on or after this day (yyyy-mm-dd) only, so switching on does not mail old dispatches. */
  from: string | null;
  /** Always copied (e.g. the marketing owner, logistics). */
  cc: string[];
  /** Client addresses, keyed by party name or PO no. as the ERP writes them (case and spacing ignored). */
  to: Record<string, string[]>;
  /** Only contracts whose account holder (ERP Our Staff Name) is one of these (user, 18-Dec-26: Puja's and Touhid's). */
  owners: string[];
  /** Account classes never mailed (SC report "Account Class"; user, 18-Dec-26: no government clients). */
  skipClasses: string[];
};

/** Day sending was switched on (user, 21-Dec-26): older invoices are never mailed when no "from" is stored. */
export const SWITCHED_ON_FROM = "2026-12-21";
export const DEFAULT_OWNERS = ["PUJA AGARWAL", "SK TOUHID ALAM"];
export const DEFAULT_SKIP_CLASSES = ["GOV. PARTIES", "RAILWAYS"];

const words = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, "");
const mails = (v: unknown) => (Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,;\s]+/) : []).map((s) => String(s).trim()).filter((s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s));

/** The stored setting, with defaults for anything missing. No stored setting at all = on from SWITCHED_ON_FROM (user, 21-Dec-26). */
export function noticeSettingFrom(value: unknown): NoticeSetting {
  if (value === undefined || value === null) value = { enabled: true, from: SWITCHED_ON_FROM };
  const v = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const to: Record<string, string[]> = {};
  if (v.to && typeof v.to === "object") for (const [k, list] of Object.entries(v.to as Record<string, unknown>)) if (words(k)) to[words(k)] = mails(list);
  const from = typeof v.from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.from) ? v.from : null;
  const list = (x: unknown, d: string[]) => (Array.isArray(x) ? x.map((y) => String(y).trim().toUpperCase()).filter(Boolean) : d);
  return { enabled: v.enabled === true, from, cc: mails(v.cc), to, owners: list(v.owners, DEFAULT_OWNERS), skipClasses: list(v.skipClasses, DEFAULT_SKIP_CLASSES) };
}

export type BillLine = {
  billNo: string; billDate: Date | null; contractNo: string; itemName: string | null; itemCode: string; um: string | null; qty: number | null;
  poNo: string | null; transporter: string | null; lrNo: string | null; lrDate: Date | null; truckNo: string | null; toPlace: string | null;
};

/** What logistics knows of one invoice: its DI no(s) and the driver of the vehicle. */
export type Logistics = { diNos: string[]; driverPhone: string | null };

export type Notice = {
  /** One notice per PO (else contract) and invoice day. */
  key: string;
  party: string;
  poNo: string | null;
  billDate: string;
  bills: string[];
  /** The DIs these invoices were made against (from logistics). */
  diNos: string[];
  to: string[];
  cc: string[];
  subject: string;
  body: string;
  /** Why it cannot go yet, if it cannot. */
  blocked: string | null;
};

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const dmy = (d: Date | null) => (d ? `${String(d.getUTCDate()).padStart(2, "0")}-${MON[d.getUTCMonth()]}-${d.getUTCFullYear()}` : "-");
const qty = (n: number | null) => (n === null ? "-" : String(Math.round(n * 1000) / 1000));
/** "7300002983(BRIJ)." -> "7300002983 (BRIJ)": the ERP's PO text, tidied for a client mail. */
const poText = (po: string | null) => (po ?? "").replace(/\.+$/, "").replace(/\s*\(/, " (").trim() || null;

/** Client addresses for a party / PO: the PO's own entry first, else the party's. */
export function addressesFor(s: NoticeSetting, party: string, poNo: string | null): string[] {
  const po = poNo ? (s.to[words(poNo)] ?? s.to[words(poNo.replace(/\(.*$/, ""))]) : undefined;
  return po?.length ? po : (s.to[words(party)] ?? []);
}

/**
 * The notices to send for invoice lines not yet noticed. `party` gives each contract's party (from the ERP contract copy);
 * `done` holds the invoice numbers already noticed. Pure.
 */
/** What the ERP says of each contract: account holder and account class (SC report). */
export type ContractMeta = { owner: string | null; accountClass: string | null };

/** Whether a contract is mailed at all: its account holder is listed and its class is not skipped. Null = yes. */
export function outOfScope(s: NoticeSetting, m: ContractMeta | undefined): string | null {
  const owner = (m?.owner ?? "").trim().toUpperCase();
  if (s.owners.length && !s.owners.includes(owner)) return `account holder ${owner || "unknown"}`;
  const cls = (m?.accountClass ?? "").trim().toUpperCase();
  if (s.skipClasses.includes(cls)) return `account class ${cls}`;
  return null;
}

export function buildNotices(lines: BillLine[], party: Map<string, string>, done: Set<string>, s: NoticeSetting, logistics: Map<string, Logistics> = new Map(), meta: Map<string, ContractMeta> = new Map(), sign = "Laser Power & Infra Limited"): Notice[] {
  const fresh = lines.filter((l) => l.billDate && !done.has(l.billNo) && (!s.from || ymd(l.billDate) >= s.from) && (!meta.size || !outOfScope(s, meta.get(l.contractNo))));
  const groups = Map.groupBy(fresh, (l) => `${words(l.poNo ?? l.contractNo)}|${ymd(l.billDate!)}`);
  return [...groups].map(([key, ls]) => {
    const first = ls[0];
    const who = party.get(first.contractNo) ?? "";
    const po = poText(first.poNo);
    const bills = [...new Set(ls.map((l) => l.billNo))].sort();
    const to = addressesFor(s, who, first.poNo);
    const day = dmy(first.billDate);
    const perBill = bills.map((b) => {
      const bl = ls.filter((l) => l.billNo === b);
      const d = bl[0];
      const lg = logistics.get(b);
      const items = bl.map((l) => `   - ${l.itemName ?? l.itemCode}: ${qty(l.qty)} ${l.um ?? ""}`.trimEnd()).join("\n");
      return [
        `Invoice no. ${b} dated ${dmy(d.billDate)}${lg?.diNos.length ? ` (against DI no. ${lg.diNos.join(", ")})` : ""}`,
        `   Dispatched: ${d.lrDate ? dmy(d.lrDate) : day}${d.transporter ? ` through ${d.transporter}` : ""}`,
        `   LR no.: ${d.lrNo ?? "-"}${d.lrDate ? ` dated ${dmy(d.lrDate)}` : ""}   Vehicle no.: ${d.truckNo ?? "-"}${lg?.driverPhone ? `   Driver: ${lg.driverPhone}` : ""}${d.toPlace ? `   To: ${d.toPlace}` : ""}`,
        items,
      ].join("\n");
    }).join("\n\n");
    return {
      key,
      party: who,
      poNo: po,
      billDate: ymd(first.billDate!),
      bills,
      diNos: [...new Set(bills.flatMap((b) => logistics.get(b)?.diNos ?? []))].sort(),
      to,
      cc: s.cc,
      subject: `Dispatch intimation${po ? ` || PO ${po}` : ""} || Invoice ${bills.length === 1 ? `no. ${bills[0]}` : `nos. ${bills[0]} to ${bills[bills.length - 1]}`} dated ${day}`,
      body: [
        "Dear Sir/Madam,",
        `This is to inform you that the following ${bills.length === 1 ? "invoice has" : `${bills.length} invoices have`} been generated on ${day}${po ? ` against your PO no. ${po}` : ""}, and the material has been dispatched as below:`,
        perBill,
        "Kindly arrange to receive the material at site, and share the signed and stamped delivery challan and the material receipt (MRC/GRN) once received.",
        `Regards,\n${sign}\n(automatic dispatch intimation)`,
      ].join("\n\n"),
      blocked: !to.length ? `No client mail address is set for ${who || "this party"}${po ? ` / PO ${po}` : ""} (setting ${NOTICE_SETTING}).`
        : meta.size && !(meta.get(first.contractNo)?.accountClass ?? "").trim() ? `Account class of ${first.contractNo} is not in the SC report, so it is not known whether ${who || "the party"} is a government client.`
        : null,
    };
  }).sort((a, b) => a.billDate.localeCompare(b.billDate) || a.key.localeCompare(b.key));
}

/** "8617576367", "+91 86175 76367" -> "+91 86175 76367"; anything that is not a 10-digit Indian mobile is kept as written. */
export function phoneText(v: string | null | undefined): string | null {
  const d = (v ?? "").replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(d) ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : (v ?? "").trim() || null;
}

/**
 * Joins invoices to logistics. Pure. `deliveries`: rows of the transporter delivery sheet; `trucks`: trucks placed in the
 * freight auction with the FO they were placed under. The delivery sheet's driver contact wins; the auction's fills a gap.
 */
export function logisticsByBill(
  lines: (Pick<BillLine, "billNo" | "truckNo"> & { foNo?: string | null })[],
  deliveries: { invoiceNo: string | null; diNo: string | null; driverPhone: string | null }[],
  trucks: { foNo: string; truckNo: string; driverMobile: string }[],
): Map<string, Logistics> {
  const plate = (s: string | null | undefined) => (s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const byInvoice = Map.groupBy(deliveries.filter((d) => d.invoiceNo), (d) => d.invoiceNo!.trim().toUpperCase());
  const byTruck = new Map(trucks.map((t) => [`${t.foNo.trim().toUpperCase()}|${plate(t.truckNo)}`, t.driverMobile]));
  const out = new Map<string, Logistics>();
  for (const l of lines) {
    if (out.has(l.billNo)) continue;
    const ds = byInvoice.get(l.billNo.toUpperCase()) ?? [];
    const diNos = [...new Set(ds.flatMap((d) => (d.diNo ?? "").toUpperCase().match(/D\d+Y-\d+/g) ?? []))].sort();
    const phone = ds.map((d) => d.driverPhone).find((p) => p?.trim()) ?? byTruck.get(`${(l.foNo ?? "").trim().toUpperCase()}|${plate(l.truckNo)}`) ?? null;
    out.set(l.billNo, { diNos, driverPhone: phoneText(phone) });
  }
  return out;
}
