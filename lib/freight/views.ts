import { db } from "../db.ts";
import { companyName, detailsOf, ranking, REJECTED } from "./rules.ts";
import type { Tp } from "./transporters.ts";
import { bidLink, TEST_TRANSPORTER, whatsapp } from "./whatsapp.ts";

/** One load with its latest auction, bids in rank order, allotments and trucks: the load's side window. */
export async function loadView(id: number) {
  const l = await db.fdLoad.findUnique({
    where: { id },
    include: {
      auctions: { orderBy: { id: "desc" }, take: 1, include: { bids: { include: { transporter: true } }, invites: { include: { transporter: { include: { contacts: { where: { active: true } } } } } } } },
      allotments: { where: { cancelledAt: null }, orderBy: { id: "asc" }, include: { transporter: true, fo: true, placements: { orderBy: { id: "asc" } } } },
    },
  });
  if (!l) return null;
  const a = l.auctions[0];
  return {
    now: new Date(), whatsapp: (await whatsapp()).mode, bidLink: bidLink(),
    id: l.id, reqNo: l.reqNo, company: l.company, party: l.party, diNos: l.diNos, ...detailsOf(l),
    stage: l.stage, foInSheet: l.stage === "NEW" && l.closedInSheet, stageReason: l.stageReason, sheetChanged: l.sheetChanged,
    auction: a && l.stage !== "NEW" ? {
      id: a.id, startsAt: a.startsAt, endsAt: a.endsAt, status: a.status,
      invited: a.invites.map((i) => ({ id: i.transporterId, name: i.transporter.name, mobiles: i.transporter.contacts.map((c) => c.mobile) })),
      bids: ranking(a.bids).map((b) => ({
        transporterId: b.transporterId, name: b.transporter.name, trusted: b.transporter.trusted, trucks: b.trucks, rate: b.rate, at: b.createdAt, remark: b.remark, enteredBy: b.enteredBy,
        earlier: a.bids.filter((x) => x.transporterId === b.transporterId && !x.voidedAt && x.id < b.id).sort((x, y) => x.id - y.id).map((x) => ({ id: x.id, rate: x.rate, at: x.createdAt, enteredBy: x.enteredBy })),
      })),
      out: a.bids.filter((b) => b.voidedAt).sort((x, y) => x.id - y.id).map((b) => ({ id: b.id, name: b.transporter.name, rate: b.rate, at: b.createdAt, reason: b.voidReason })),
    } : null,
    allotments: l.allotments.map((x) => ({
      id: x.id, transporterId: x.transporterId, name: x.transporter.name, trucks: x.trucks, rate: x.rate, reason: x.reason, confirmedBy: x.confirmedBy,
      fo: x.fo?.foNo ?? null, placements: x.placements.map((p) => ({ id: p.id, truckNo: p.truckNo, driverMobile: p.driverMobile, enteredBy: p.enteredBy })),
    })),
  };
}

/** What "Start auction" offers: the new loads and the transporters that can be invited. */
export async function startView() {
  const { mode } = await whatsapp();
  const [loads, all] = await Promise.all([
    db.fdLoad.findMany({ where: { stage: "NEW", closedInSheet: false }, orderBy: { id: "asc" }, select: { id: true, reqNo: true, company: true, companyCode: true, loading: true, unloading: true, truckType: true, trucksNeeded: true, requiredDate: true } }),
    db.fdTransporter.findMany({ where: { active: true, name: mode === "test" ? TEST_TRANSPORTER : { not: TEST_TRANSPORTER } }, orderBy: { name: "asc" }, select: { id: true, name: true, trusted: true, routes: true, contacts: { where: { active: true }, select: { id: true } } } }),
  ]);
  const ready = all.filter((t) => t.contacts.length > 0);
  return { whatsapp: mode, loads: loads.map(({ company, companyCode, ...l }) => ({ ...l, company: companyName(companyCode, company) })), transporters: ready.map((t) => ({ id: t.id, name: t.name, trusted: t.trusted, routes: t.routes })), withoutMobile: all.length - ready.length };
}

export const transporterDetail = (id: number) =>
  db.fdTransporter.findUnique({ where: { id }, include: { contacts: { where: { active: true }, orderBy: { id: "asc" }, select: { id: true, name: true, mobile: true, email: true } } } });

/**
 * What one transporter may see. Built field by field: no other transporter's name, rate or count, and no party. The full
 * addresses with their contacts are shown to everyone invited (user, 17-Dec-26).
 */
export async function transporterView(tp: Tp) {
  const [auctions, won] = await Promise.all([
    db.fdAuction.findMany({
      where: { invites: { some: { transporterId: tp.transporterId } }, OR: [{ status: "OPEN" }, { status: "CLOSED", endsAt: { gt: new Date(Date.now() - 86400_000) } }] },
      orderBy: [{ endsAt: "asc" }, { id: "asc" }], include: { load: true, bids: true },
    }),
    db.fdAllotment.findMany({
      where: { transporterId: tp.transporterId, cancelledAt: null, load: { stage: { in: ["ALLOTMENT", "FO_TRUCK", "DONE"] } }, createdAt: { gt: new Date(Date.now() - 15 * 86400_000) } },
      orderBy: { id: "desc" }, include: { load: true, fo: true, placements: { orderBy: { id: "asc" } } },
    }),
  ]);
  const now = new Date();
  return {
    now, transporter: tp.transporter, mobile: tp.mobile,
    auctions: auctions.map((a) => {
      const ranked = ranking(a.bids);
      const i = ranked.findIndex((b) => b.transporterId === tp.transporterId);
      const l = a.load;
      return {
        id: a.id, startsAt: a.startsAt, endsAt: a.endsAt, open: a.status === "OPEN" && a.endsAt > now,
        reqNo: l.reqNo, ...detailsOf(l),
        myRank: i < 0 ? null : i + 1, myRate: i < 0 ? null : ranked[i].rate, myTrucks: i < 0 ? null : ranked[i].trucks, myRemark: i < 0 ? "" : ranked[i].remark, byLaser: i >= 0 && ranked[i].enteredBy !== "",
        rejected: i < 0 && a.bids.some((b) => b.transporterId === tp.transporterId && b.voidReason.startsWith(REJECTED)), // only that it was, not why
      };
    }),
    won: won.map((w) => ({
      id: w.id, reqNo: w.load.reqNo, ...detailsOf(w.load),
      trucks: w.trucks, fo: w.fo?.foNo ?? null, placements: w.placements.map((p) => ({ truckNo: p.truckNo, driverMobile: p.driverMobile })),
    })),
  };
}

/** A view as the browser gets it: dates are ISO text. */
export type Wire<T> = T extends Date ? string : T extends (infer U)[] ? Wire<U>[] : T extends object ? { [K in keyof T]: Wire<T[K]> } : T;
export type LoadView = Wire<NonNullable<Awaited<ReturnType<typeof loadView>>>>;
export type StartView = Wire<Awaited<ReturnType<typeof startView>>>;
export type TransporterDetail = Wire<NonNullable<Awaited<ReturnType<typeof transporterDetail>>>>;
export type TransporterView = Wire<Awaited<ReturnType<typeof transporterView>>>;
