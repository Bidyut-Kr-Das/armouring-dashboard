// Freight auction rules (user, 16-Dec-26), with no database access: used by the server, the pages and tests.
export const AUCTION = { startInMin: 10, gapMin: 0, durationMin: 60, lateWindowMs: 3 * 60_000, maxExtensions: 5 };

/** What a transporter is told about a load, in this order (user, 17-Dec-26); staff may edit the same fields. */
export const DETAILS = [
  ["requiredDate", "Requirement date"], ["urgency", "Urgency"], ["loading", "Loading"], ["loadingAddress", "Loading full address and contact"], ["unloading", "Unloading"],
  ["unloadingAddress", "Unloading full address and contact"], ["trucksNeeded", "Trucks"], ["truckType", "Truck type"], ["dalaLength", "Dala length (ft)"], ["weightMt", "Approx weight (MT)"],
  ["item", "Items"], ["drums", "No. of drums"], ["drumType", "Drum type"], ["drumSize", "Drum size"], ["weightPerDrum", "Weight per drum (kg)"],
] as const;
export type DetailKey = (typeof DETAILS)[number][0];
export type LoadDetails = Record<Exclude<DetailKey, "trucksNeeded">, string> & { trucksNeeded: number };
/** The details alone, for a page or a message. */
export const detailsOf = (l: LoadDetails) => Object.fromEntries(DETAILS.map(([k]) => [k, l[k]])) as LoadDetails;

/** A refusal shown to the reader as it is; anything else thrown is a fault and stays in the server log. */
export class FreightError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface BidLike { id: number; transporterId: number; rate: number; trucks: number; createdAt: Date; voidedAt: Date | null }

/** Each transporter's current bid, lowest rate first. Same rate: the earlier bid ranks higher. */
export function ranking<T extends BidLike>(bids: T[]): T[] {
  const current = new Map<number, T>();
  for (const b of bids) {
    if (b.voidedAt) continue;
    const c = current.get(b.transporterId);
    if (!c || b.id > c.id) current.set(b.transporterId, b);
  }
  return [...current.values()].sort((a, b) => a.rate - b.rate || a.id - b.id);
}

/** New end time when a bid lands in the last 3 minutes, or null when it does not move. */
export function extendedEnd(now: Date, endsAt: Date, extensionCount: number): Date | null {
  if (extensionCount >= AUCTION.maxExtensions || endsAt.getTime() - now.getTime() > AUCTION.lateWindowMs) return null;
  return new Date(now.getTime() + AUCTION.lateWindowMs);
}

/** 10-digit Indian mobile, or null. */
export function cleanMobile(s: string): string | null {
  const d = s.replace(/\D/g, "").replace(/^(?:0|91)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

/** Indian truck number such as WB37G6964, or null. */
export function cleanTruckNo(s: string): string | null {
  const t = s.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return /^([A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}|\d{2}BH\d{4}[A-Z]{1,2})$/.test(t) ? t : null;
}

export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** How the void reason of a rejected offer begins; any other reason = a bid removed as a mistake. */
export const REJECTED = "Offer rejected";

/** Short company names for the company filter (user, 18-Dec-26); a code not listed shows the sheet's own name. */
export const COMPANY_NAMES: Record<string, string> = { LP_S: "Laser Power", UI_S: "UIC", GM_A: "G. M. Dalui", CE_A: "Ceebuild" };
export const companyName = (code: string, sheetName: string) => COMPANY_NAMES[code] ?? sheetName;

/** Today in India, YYYY-MM-DD. */
export const todayIst = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
