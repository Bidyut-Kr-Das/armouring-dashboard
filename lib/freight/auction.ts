import { db } from "../db.ts";
import { audit, inTx, lockLoad, type Tx } from "./core.ts";
import { dmyOf, parseDmy } from "../tender/logistics.ts";
import { AUCTION, DETAILS, detailsOf, extendedEnd, FreightError, ranking, REJECTED, rupees, todayIst, type LoadDetails } from "./rules.ts";
import { bidLink, plain, TEST_TRANSPORTER, whatsapp, type Message } from "./whatsapp.ts";

/** The auction, with its load row locked. */
async function lockAuction(tx: Tx, auctionId: number) {
  const a = await tx.fdAuction.findUnique({ where: { id: auctionId }, select: { loadId: true } });
  if (!a) throw new FreightError(404, "Auction not found.");
  const now = await lockLoad(tx, a.loadId);
  const auction = await tx.fdAuction.findUniqueOrThrow({ where: { id: auctionId }, include: { load: true, bids: true } });
  return { auction, now };
}

/** `dates`: the requirement date Laser sets for a load as the auction starts (load id → "2026-12-24"); it replaces the sheet's date
 *  on the load (user, 23-Dec-26). A load not in it keeps the sheet's date. */
export interface StartInput { loadIds: number[]; transporterIds: number[]; startInMin?: number; gapMin?: number; durationMin?: number; dates?: Record<string, string> }

/** Starts one auction per load, `gapMin` apart, for the same transporters. Returns the invitations to send. */
export async function startAuctions(input: StartInput, actor: string) {
  const { startInMin = AUCTION.startInMin, gapMin = AUCTION.gapMin, durationMin = AUCTION.durationMin } = input;
  const loadIds = [...new Set(input.loadIds)].sort((a, b) => a - b); // one lock order, so two starts cannot block each other
  const test = (await whatsapp()).mode === "test"; // in test mode only our own number takes part, outside it never
  return inTx(async (tx) => {
    const transporters = await tx.fdTransporter.findMany({
      where: { id: { in: input.transporterIds }, name: test ? TEST_TRANSPORTER : { not: TEST_TRANSPORTER }, active: true, contacts: { some: { active: true } } },
      include: { contacts: { where: { active: true } } },
    });
    if (!transporters.length) throw new FreightError(400, "Choose at least one transporter with a mobile number.");
    const lines: string[] = [], full = loadIds.length <= 3;
    let now0 = new Date(); // more loads: the long details are on the link, the message stays readable
    for (const [i, id] of loadIds.entries()) {
      const now = await lockLoad(tx, id);
      let load = await tx.fdLoad.findUnique({ where: { id } });
      if (!load) throw new FreightError(404, "Load not found.");
      const set = input.dates?.[String(id)];
      if (set !== undefined) {
        const requiredDate = dmyOf(set);
        if (!requiredDate) throw new FreightError(400, `Write the requirement date of ${load.reqNo}.`);
        if (requiredDate !== load.requiredDate) {
          await audit(tx, actor, "REQUIRED_DATE", load.reqNo, `${load.requiredDate || "(blank)"} to ${requiredDate}`);
          load = await tx.fdLoad.update({ where: { id }, data: { requiredDate } });
        }
      }
      if (load.stage !== "NEW") throw new FreightError(409, `${load.reqNo} already has an auction.`);
      if (load.closedInSheet) throw new FreightError(409, `${load.reqNo} is closed in the truck requirement sheet.`);
      const needed = parseDmy(load.requiredDate);
      if (needed && needed <= todayIst()) throw new FreightError(409, `${load.reqNo} is needed on ${load.requiredDate}. Only loads needed after today are auctioned.`);
      if (i === 0) now0 = now;
      const startsAt = new Date(now.getTime() + (startInMin + gapMin * i) * 60_000);
      const endsAt = new Date(startsAt.getTime() + durationMin * 60_000);
      await tx.fdAuction.create({ data: { loadId: id, startsAt, endsAt, invites: { create: transporters.map((t) => ({ transporterId: t.id })) } } });
      await tx.fdLoad.update({ where: { id }, data: { stage: "LIVE", stageReason: "" } });
      await audit(tx, actor, "AUCTION_START", load.reqNo, `${transporters.length} transporters, ${durationMin} min`);
      const t = startsAt.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
      lines.push(full
        ? [`*${i + 1}. ${load.reqNo}* (rates open at ${t})`, ...DETAILS.filter(([k]) => load[k]).map(([k, label]) => `${label}: ${load[k]}`)].join("\n")
        : `${i + 1}. *${load.reqNo}* ${load.loading} to ${load.unloading || "(see address)"}, ${load.truckType}, ${load.trucksNeeded} truck, ${load.requiredDate}, from ${t}`);
    }
    const loadsWord = `${lines.length} load${lines.length > 1 ? "s" : ""}`;
    const from = new Date(now0.getTime() + startInMin * 60_000).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
    // WhatsApp: short - the auction has started and the link; the load details are on the link and in the email (user, 23-Dec-26)
    const text = `*Laser Group Freight Auction*\nA new auction is open for your rates (${loadsWord}, from ${from}).\nGive your rate here: ${bidLink()}`;
    const detailed = `${loadsWord} open for rates:\n\n${lines.join(full ? "\n\n" : "\n")}\n\nGive your rate for ${lines.length > 1 ? "all loads" : "it"} here: ${bidLink()}`;
    const subject = `Laser Group Freight Auction - ${loadsWord} open for rates`;
    const messages: Message[] = transporters.flatMap((t) => t.contacts.map((c) => ({
      mobile: c.mobile, text,
      mail: { subject, body: `Dear ${c.name || t.name},\n\n${plain(detailed)}\n\nTo sign in: open the link, write your mobile number ${c.mobile} and ask for the login code. The code comes on WhatsApp and on this email.\n\nRegards,\nLogistics, Laser Group` },
    })));
    return { started: loadIds.length, invited: transporters.length, messages };
  });
}

export async function placeBid(input: { auctionId: number; transporterId: number; contactId: number; rate: number; trucks?: number; remark?: string }) {
  return inTx(async (tx) => {
    const { auction, now } = await lockAuction(tx, input.auctionId);
    const invited = await tx.fdInvite.findUnique({ where: { auctionId_transporterId: { auctionId: auction.id, transporterId: input.transporterId } } });
    if (!invited) throw new FreightError(404, "Auction not found.");
    if (auction.status !== "OPEN" || now >= auction.endsAt) throw new FreightError(409, "This auction is over.");
    if (now < auction.startsAt) throw new FreightError(409, "This auction has not started yet.");
    const trucks = input.trucks ?? auction.load.trucksNeeded;
    if (trucks > auction.load.trucksNeeded) throw new FreightError(400, `Trucks needed: ${auction.load.trucksNeeded}. You cannot offer more.`);
    const mine = ranking(auction.bids).find((b) => b.transporterId === input.transporterId);
    const remark = input.remark?.trim() ?? mine?.remark ?? "";
    if (mine && input.rate === mine.rate && (trucks !== mine.trucks || remark !== mine.remark)) {
      // the same rate with another quantity or remark: the offer keeps its place
      await tx.fdBid.update({ where: { id: mine.id }, data: { trucks, remark } });
      return { rank: ranking(auction.bids).findIndex((b) => b.id === mine.id) + 1, endsAt: auction.endsAt };
    }
    if (mine && input.rate >= mine.rate) throw new FreightError(409, `The new rate must be below ${rupees(mine.rate)}.`);
    const bid = await tx.fdBid.create({ data: { auctionId: auction.id, transporterId: input.transporterId, contactId: input.contactId, rate: input.rate, trucks, remark, createdAt: now } });
    const endsAt = extendedEnd(now, auction.endsAt, auction.extensionCount);
    if (endsAt) await tx.fdAuction.update({ where: { id: auction.id }, data: { endsAt, extensionCount: { increment: 1 } } });
    return { rank: ranking([...auction.bids, bid]).findIndex((b) => b.transporterId === input.transporterId) + 1, endsAt: endsAt ?? auction.endsAt };
  });
}

/**
 * Laser writes an invited transporter's rate itself, while rates are open or before the offer is accepted: one told on the
 * phone, or agreed in talks. Higher or lower; who wrote it and why is kept and shown.
 */
export const setRate = (input: { auctionId: number; transporterId: number; rate: number; trucks: number; reason: string }, actor: string) =>
  inTx(async (tx) => {
    const { auction, now } = await lockAuction(tx, input.auctionId);
    if (!["LIVE", "ALLOTMENT"].includes(auction.load.stage) || auction.status === "CANCELLED") throw new FreightError(409, "Rates can no longer be changed.");
    if (input.trucks > auction.load.trucksNeeded) throw new FreightError(400, `Trucks needed: ${auction.load.trucksNeeded}.`);
    if (await tx.fdAllotment.count({ where: { loadId: auction.loadId, transporterId: input.transporterId, cancelledAt: null } })) throw new FreightError(409, "This offer is already accepted. Undo it first.");
    const invite = await tx.fdInvite.findUnique({ where: { auctionId_transporterId: { auctionId: auction.id, transporterId: input.transporterId } } });
    const contact = await tx.fdContact.findFirst({ where: { transporterId: input.transporterId, active: true }, include: { transporter: true } });
    if (!invite || !contact) throw new FreightError(404, "This transporter is not invited to this auction.");
    const old = ranking(auction.bids).find((b) => b.transporterId === input.transporterId);
    await tx.fdBid.create({ data: { auctionId: auction.id, transporterId: input.transporterId, contactId: contact.id, rate: input.rate, trucks: input.trucks, remark: old?.remark ?? "", enteredBy: actor, createdAt: now } });
    await audit(tx, actor, "RATE_BY_LASER", auction.load.reqNo, `${contact.transporter.name}: ${old ? `${rupees(old.rate)} to ` : ""}${rupees(input.rate)}, ${input.trucks} truck: ${input.reason}`);
  });

/** Changes what transporters read about a load, also while its auction runs. Every change is written in the History tab. */
export const editLoad = (loadId: number, input: LoadDetails, actor: string) =>
  inTx(async (tx) => {
    await lockLoad(tx, loadId);
    const load = await tx.fdLoad.findUnique({ where: { id: loadId }, include: { allotments: { where: { cancelledAt: null } } } });
    if (!load) throw new FreightError(404, "Load not found.");
    if (!["NEW", "LIVE", "ALLOTMENT"].includes(load.stage)) throw new FreightError(409, "This load can no longer be changed.");
    const given = load.allotments.reduce((n, a) => n + a.trucks, 0);
    if (input.trucksNeeded < given) throw new FreightError(409, `${given} truck are already given. Trucks cannot be fewer.`);
    const next = detailsOf(input), changed = DETAILS.filter(([k]) => next[k] !== load[k]);
    if (!changed.length) return;
    await tx.fdLoad.update({ where: { id: loadId }, data: next });
    await audit(tx, actor, "LOAD_EDIT", load.reqNo, changed.map(([k, label]) => `${label}: ${load[k] || "(blank)"} to ${next[k] || "(blank)"}`).join("; "));
  });

/** Removes a transporter's bids from this auction (a typing mistake), so it can bid again at any rate. */
export const voidBid = (auctionId: number, transporterId: number, reason: string, actor: string) =>
  inTx(async (tx) => {
    const { auction, now } = await lockAuction(tx, auctionId);
    if (auction.load.stage !== "LIVE" && auction.load.stage !== "ALLOTMENT") throw new FreightError(409, "Bids can no longer be removed.");
    if (await tx.fdAllotment.count({ where: { loadId: auction.loadId, transporterId, cancelledAt: null } })) throw new FreightError(409, "This transporter is already allotted. Undo the allotment first.");
    const r = await tx.fdBid.updateMany({ where: { auctionId, transporterId, voidedAt: null }, data: { voidedAt: now, voidReason: reason } });
    if (!r.count) throw new FreightError(404, "Bid not found.");
    const t = await tx.fdTransporter.findUniqueOrThrow({ where: { id: transporterId } });
    await audit(tx, actor, "BID_REMOVE", auction.load.reqNo, `${t.name}: ${reason}`);
  });

/** The answer to an offer is no: it leaves the ranking, the next one becomes L1; with no offer left the load is free again. */
export const rejectOffer = (auctionId: number, transporterId: number, reason: string, actor: string) =>
  inTx(async (tx) => {
    const { auction, now } = await lockAuction(tx, auctionId);
    if (auction.load.stage !== "ALLOTMENT" || auction.status !== "CLOSED") throw new FreightError(409, "An offer is accepted or rejected after the auction has closed.");
    const given = await tx.fdAllotment.findMany({ where: { loadId: auction.loadId, cancelledAt: null }, select: { transporterId: true } });
    if (given.some((x) => x.transporterId === transporterId)) throw new FreightError(409, "This offer is already accepted. Undo it first.");
    const bids = ranking(auction.bids), bid = bids.find((b) => b.transporterId === transporterId);
    if (!bid) throw new FreightError(404, "Offer not found.");
    await tx.fdBid.updateMany({ where: { auctionId, transporterId, voidedAt: null }, data: { voidedAt: now, voidReason: `${REJECTED}: ${reason}` } });
    if (bids.length === 1) await tx.fdLoad.update({ where: { id: auction.loadId }, data: { stage: "NEW", stageReason: "Every offer was rejected" } });
    const t = await tx.fdTransporter.findUniqueOrThrow({ where: { id: transporterId } });
    await audit(tx, actor, "OFFER_REJECT", auction.load.reqNo, `${t.name} at ${rupees(bid.rate)}: ${reason}`);
  });

export const addTime = (auctionId: number, minutes: number, reason: string, actor: string) =>
  inTx(async (tx) => {
    const { auction, now } = await lockAuction(tx, auctionId);
    if (auction.status !== "OPEN" || now >= auction.endsAt) throw new FreightError(409, "This auction is over.");
    await tx.fdAuction.update({ where: { id: auctionId }, data: { endsAt: new Date(auction.endsAt.getTime() + minutes * 60_000) } });
    await audit(tx, actor, "AUCTION_ADD_TIME", auction.load.reqNo, `${minutes} min: ${reason}`);
  });

export const cancelAuction = (auctionId: number, reason: string, actor: string) =>
  inTx(async (tx) => {
    const { auction } = await lockAuction(tx, auctionId);
    if (auction.status !== "OPEN") throw new FreightError(409, "This auction is already closed.");
    await tx.fdAuction.update({ where: { id: auctionId }, data: { status: "CANCELLED", endReason: reason } });
    await tx.fdLoad.update({ where: { id: auction.loadId }, data: { stage: "NEW", stageReason: `Auction cancelled: ${reason}` } });
    await audit(tx, actor, "AUCTION_CANCEL", auction.load.reqNo, reason);
  });

export const wonText = (load: { loading: string; unloading: string }, trucks: number) =>
  `*Laser Group Freight Auction*\nYou have got the load: ${load.loading} to ${load.unloading}, ${trucks} truck.\nEnter the truck and driver number here: ${bidLink()}`;

/** False = nothing closed. The offers then wait for a person: nothing is accepted by itself (user, 17-Dec-26). */
async function close(tx: Tx, auctionId: number, actor: string, early: boolean): Promise<boolean> {
  const { auction, now } = await lockAuction(tx, auctionId);
  if (auction.status !== "OPEN") {
    if (early) throw new FreightError(409, "This auction is already closed.");
    return false;
  }
  if (!early && now < auction.endsAt) return false; // a late bid moved the end while we waited for the lock
  const bids = ranking(auction.bids);
  await tx.fdAuction.update({ where: { id: auctionId }, data: { status: "CLOSED", ...(now < auction.endsAt ? { endsAt: now } : {}) } });
  await tx.fdLoad.update({ where: { id: auction.loadId }, data: bids.length ? { stage: "ALLOTMENT", stageReason: "" } : { stage: "NEW", stageReason: "No bid came" } });
  await audit(tx, actor, "AUCTION_CLOSE", auction.load.reqNo, bids.length ? `${bids.length} transporters, lowest ${rupees(bids[0].rate)}` : "no bids");
  return true;
}

export const closeNow = (auctionId: number, actor: string) => inTx((tx) => close(tx, auctionId, actor, true));

/**
 * Closes every auction whose time is over. Vercel keeps no worker running, so each page and poll asks first; a bid after the
 * end is refused by the clock in any case, so nothing depends on when this runs.
 */
export async function closeDue(): Promise<number> {
  const due = await db.fdAuction.findMany({ where: { status: "OPEN", endsAt: { lte: new Date() } }, select: { id: true } });
  let n = 0;
  for (const a of due) if (await inTx((tx) => close(tx, a.id, "system", false))) n++;
  return n;
}
