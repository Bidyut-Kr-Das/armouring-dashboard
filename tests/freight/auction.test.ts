import { beforeEach, describe, expect, test } from "vitest";
import type { Requisition } from "../../lib/tender/logistics.ts";
import { todayIst, cleanMobile, cleanTruckNo, extendedEnd, ranking } from "../../lib/freight/rules.ts";

const bid = (id: number, transporterId: number, rate: number, voided = false) => ({ id, transporterId, rate, trucks: 1, createdAt: new Date(id), voidedAt: voided ? new Date() : null });

describe("rules", () => {
  test("ranking: last bid of each, lowest first, the earlier one on a tie, removed bids left out", () => {
    expect(ranking([bid(1, 1, 500), bid(2, 2, 400), bid(3, 1, 400), bid(4, 3, 100, true)]).map((b) => b.id)).toEqual([2, 3]);
  });
  test("a bid in the last 3 minutes moves the end, at most 5 times", () => {
    const now = new Date(0);
    expect(extendedEnd(now, new Date(179_000), 0)).toEqual(new Date(180_000));
    expect(extendedEnd(now, new Date(181_000), 0)).toBeNull();
    expect(extendedEnd(now, new Date(1000), 5)).toBeNull();
  });
  test("mobile and truck numbers", () => {
    expect([cleanMobile("+91 98300 12345"), cleanMobile("09830012345"), cleanMobile("12345")]).toEqual(["9830012345", "9830012345", null]);
    expect([cleanTruckNo("wb 37 g-6964"), cleanTruckNo("22BH1234AA"), cleanTruckNo("TRUCK")]).toEqual(["WB37G6964", "22BH1234AA", null]);
  });
});

// The whole journey needs a Postgres of its own: it empties the fd_ tables, so it only ever runs on this computer's.
//   FREIGHT_TEST_DATABASE_URL=postgresql://...@127.0.0.1:5432/x npx vitest run tests/freight
const URL_ = process.env.FREIGHT_TEST_DATABASE_URL ?? "";
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_);
if (local) process.env.DATABASE_URL = URL_;
delete process.env.RABBITMQ_URL; // no test may send a message

describe.skipIf(!local)("journey", async () => {
  if (!local) return;
  const { db } = await import("../../lib/db.ts");
  const A = await import("../../lib/freight/auction.ts"), L = await import("../../lib/freight/allot.ts"), T = await import("../../lib/freight/transporters.ts"), V = await import("../../lib/freight/views.ts");
  const { applyLoads, openLoads } = await import("../../lib/freight/loads.ts");

  const day = (n: number) => new Date(Date.parse(todayIst()) + n * 86400_000).toISOString().slice(0, 10);
  const req = (o: Partial<Requisition> = {}): Requisition => ({
    company: "LASER MFG SALE", reqNo: "LP_S-1", loading: "DHULAGARH", unloading: "MATI", trucks: "1", truckType: "Trailer", urgency: "", status: "PENDING", reqDate: day(1), reqDateText: "01-Jan-2099", requisitionBy: "",
    diNos: ["D1Y-1"], party: "SECRET PARTY", items: "CABLES", drums: "4", weightMt: "20", fo: "", loadingAddress: "", unloadingAddress: "Store, 9999911111", drumType: "STEEL", drumSize: "", weightPerDrumKg: "", dalaLengthFt: "40", ...o,
  });
  const tp = async (name: string, mobile: string, trusted = false) => {
    const id = await T.saveTransporter({ name, trusted, active: true, routes: "", truckTypes: "", remarks: "", contacts: [{ name: "", mobile }] }, "t");
    return { transporterId: id, contactId: (await db.fdContact.findUniqueOrThrow({ where: { mobile } })).id };
  };
  const setup = async (trucks = "1", trusted = false) => {
    await applyLoads(openLoads([req({ trucks })]));
    const a = await tp("ALPHA", "9000000001", trusted), b = await tp("BETA", "9000000002");
    const load = await db.fdLoad.findFirstOrThrow();
    await A.startAuctions({ loadIds: [load.id], transporterIds: [a.transporterId, b.transporterId], startInMin: 0 }, "t");
    return { a, b, loadId: load.id, auctionId: (await db.fdAuction.findFirstOrThrow()).id };
  };
  const stage = async () => (await db.fdLoad.findFirstOrThrow()).stage;

  beforeEach(async () => {
    await db.appSetting.deleteMany({ where: { key: "freight_whatsapp" } }); // the switch starts off
    await db.$executeRawUnsafe("TRUNCATE fd_transporter, fd_contact, fd_login_code, fd_session, fd_load, fd_auction, fd_invite, fd_bid, fd_allotment, fd_fo, fd_truck, fd_audit RESTART IDENTITY CASCADE");
  });

  test("loads: Planning's list, any date, every company; one that leaves the sheet closes, unless it is in auction", async () => {
    const rows = openLoads([req(), req({ reqNo: "UI_S-1" }), req({ reqNo: "LP_S-2", fo: "FR1" }), req({ reqNo: "LP_S-3", status: "CANCELLED" }), req({ reqNo: "LP_S-4", reqDate: todayIst() }), req({ reqNo: "LP_S-5", reqDate: day(2) })]);
    expect(rows.map((r) => r.reqNo)).toEqual(["LP_S-4", "LP_S-1", "UI_S-1", "LP_S-5"]);
    await applyLoads(rows);
    expect(await applyLoads(rows)).toEqual({ added: 0, closed: 0 });
    await applyLoads(openLoads([req({ unloading: "KANPUR" })]));
    expect(await db.fdLoad.findMany({ orderBy: { id: "asc" }, select: { unloading: true, closedInSheet: true } })).toEqual([{ unloading: "KANPUR", closedInSheet: false }, { unloading: "MATI", closedInSheet: true }]);
  });

  test("several loads make one message for each number, and a load needed today is refused", async () => {
    await applyLoads(openLoads([req(), req({ reqNo: "LP_S-2", unloading: "KANPUR" })]));
    const a = await tp("ALPHA", "9000000001"), b = await tp("BETA", "9000000002"), ids = (await db.fdLoad.findMany()).map((l) => l.id);
    await db.fdLoad.update({ where: { id: ids[0] }, data: { requiredDate: "01-Jan-2026" } });
    await expect(A.startAuctions({ loadIds: ids, transporterIds: [a.transporterId] }, "t")).rejects.toThrow("after today");
    await db.fdLoad.update({ where: { id: ids[0] }, data: { requiredDate: "01-Jan-2099" } });
    const r = await A.startAuctions({ loadIds: ids, transporterIds: [a.transporterId, b.transporterId], startInMin: 0 }, "t");
    expect(r.messages.map((m) => m.mobile)).toEqual(["9000000001", "9000000002"]);
    expect(r.messages[0].text).toContain("A new auction is open for your rates (2 loads"); // WhatsApp: short, the link only
    expect(r.messages[0].text).toContain("/transporter");
    expect(r.messages[0].text).not.toContain("LP_S-1");
    for (const part of ["LP_S-1", "LP_S-2", "Dala length (ft): 40", "Unloading full address and contact: Store, 9999911111"]) expect(r.messages[0].mail?.body).toContain(part);
    // the same invitation by email: plain text, the link, how to get the login code (user, 23-Dec-26)
    expect(r.messages[0].mail?.subject).toContain("2 loads open for rates");
    for (const part of ["LP_S-1", "/transporter", "login code", "9000000001"]) expect(r.messages[0].mail?.body).toContain(part);
    expect(r.messages[0].mail?.body).not.toContain("*");
  });

  test("the requirement date set at the start replaces the sheet's date on the load, and is still checked", async () => {
    await applyLoads(openLoads([req({ reqDateText: "" })]));
    const a = await tp("ALPHA", "9000000001"), id = (await db.fdLoad.findFirstOrThrow()).id;
    await expect(A.startAuctions({ loadIds: [id], transporterIds: [a.transporterId], dates: { [id]: todayIst() } }, "t")).rejects.toThrow("after today");
    const r = await A.startAuctions({ loadIds: [id], transporterIds: [a.transporterId], startInMin: 0, dates: { [id]: "2099-01-05" } }, "t");
    expect(r.messages[0].mail?.body).toContain("05-Jan-2099");
    expect((await db.fdLoad.findFirstOrThrow()).requiredDate).toBe("05-Jan-2099");
  });

  test("quantity, remark, and a price or detail changed by Laser while the auction runs", async () => {
    const { a, b, loadId, auctionId } = await setup("2");
    await A.placeBid({ auctionId, ...a, rate: 5000, trucks: 1, remark: "Truck by 6 pm" });
    await A.placeBid({ auctionId, ...a, rate: 5000, trucks: 2, remark: "Truck by 8 pm" }); // same rate: changes the offer, not its place
    expect(await db.fdBid.findMany({ select: { rate: true, trucks: true, remark: true } })).toEqual([{ rate: 5000, trucks: 2, remark: "Truck by 8 pm" }]);
    await A.setRate({ auctionId, transporterId: a.transporterId, rate: 5200, trucks: 2, reason: "told on phone" }, "Minmoy");
    await A.setRate({ auctionId, transporterId: b.transporterId, rate: 5100, trucks: 1, reason: "told on phone" }, "Minmoy");
    const v = await V.loadView(loadId);
    expect(v?.auction?.bids.map((x) => [x.name, x.rate, x.enteredBy, x.remark])).toEqual([["BETA", 5100, "Minmoy", ""], ["ALPHA", 5200, "Minmoy", "Truck by 8 pm"]]);
    const l = await db.fdLoad.findFirstOrThrow();
    await A.editLoad(loadId, { ...l, truckType: "Open body", trucksNeeded: 3 }, "Minmoy");
    const seen = (await V.transporterView({ ...a, transporter: "ALPHA", mobile: "9000000001" })).auctions[0];
    expect([seen.truckType, seen.trucksNeeded, seen.myRate, seen.byLaser]).toEqual(["Open body", 3, 5200, true]);
    expect((await db.fdAudit.findFirstOrThrow({ where: { action: "LOAD_EDIT" } })).detail).toBe("Trucks: 2 to 3; Truck type: Trailer to Open body");
  });

  test("auction to truck number: lower bids only, L1 needs no reason, FO per company, then done", async () => {
    const { a, b, loadId, auctionId } = await setup();
    await A.placeBid({ auctionId, ...a, rate: 40_000 });
    await expect(A.placeBid({ auctionId, ...a, rate: 40_000 })).rejects.toThrow("below");
    expect((await A.placeBid({ auctionId, ...b, rate: 39_000 })).rank).toBe(1);
    const seen = JSON.stringify(await V.transporterView({ ...a, transporter: "ALPHA", mobile: "9000000001" }));
    expect(seen).toContain('"myRank":2');
    for (const secret of ["BETA", "39000", "SECRET PARTY"]) expect(seen).not.toContain(secret);
    await A.closeNow(auctionId, "t");
    expect(await stage()).toBe("ALLOTMENT");
    await expect(A.placeBid({ auctionId, ...a, rate: 1000 })).rejects.toThrow("over");
    await expect(L.allot({ loadId, transporterId: a.transporterId, trucks: 1, rate: 40_000 }, "t")).rejects.toThrow("reason");
    const won = await L.allot({ loadId, transporterId: b.transporterId, trucks: 1, rate: 39_000 }, "t");
    expect(won[0].mail?.subject).toContain("your offer is accepted - LP_S-1");
    for (const part of ["Dear BETA", "accept your offer", "₹39,000 per truck", "/transporter"]) expect(won[0].mail?.body).toContain(part);
    const x = await db.fdAllotment.findFirstOrThrow();
    expect(await L.saveFo(x.id, "fr26-1", "t")).toBe("FO_TRUCK");
    await expect(L.undoAllot(x.id, "why", "t")).rejects.toThrow("FO is made");
    await expect(L.addTruck({ allotmentId: x.id, truckNo: "WB37G6964", driverMobile: "9123835780", transporterId: a.transporterId }, "ALPHA")).rejects.toThrow("not found");
    expect(await L.addTruck({ allotmentId: x.id, truckNo: "WB37G6964", driverMobile: "9000000009", transporterId: b.transporterId }, "BETA")).toBe("DONE");
    expect(JSON.stringify(await V.transporterView({ ...b, transporter: "BETA", mobile: "9000000002" }))).toContain("9999911111");
  });

  test("offers wait for a person: reject L1 and L2 becomes L1; all rejected frees the load", async () => {
    const { a, b, loadId, auctionId } = await setup("1", true);
    await A.placeBid({ auctionId, ...a, rate: 6000 });
    await A.placeBid({ auctionId, ...a, rate: 5000 });
    await A.placeBid({ auctionId, ...b, rate: 5500 });
    await expect(A.rejectOffer(auctionId, a.transporterId, "why", "t")).rejects.toThrow("after the auction has closed");
    await db.fdAuction.updateMany({ data: { endsAt: new Date(Date.now() - 1000) } });
    expect([await A.closeDue(), await A.closeDue(), await db.fdAllotment.count()]).toEqual([1, 0, 0]); // trusted, yet not accepted by itself
    const v = await V.loadView(loadId);
    expect(v?.auction?.bids.map((x) => [x.name, x.rate, x.earlier.map((e) => e.rate)])).toEqual([["ALPHA", 5000, [6000]], ["BETA", 5500, []]]);
    await A.rejectOffer(auctionId, a.transporterId, "truck is old", "t");
    const seen = await V.transporterView({ ...a, transporter: "ALPHA", mobile: "9000000001" });
    expect(seen.auctions[0].rejected).toBe(true);
    expect(JSON.stringify(seen)).not.toContain("truck is old");
    await expect(L.allot({ loadId, transporterId: a.transporterId, trucks: 1, rate: 5000 }, "t")).rejects.toThrow("did not bid");
    await L.allot({ loadId, transporterId: b.transporterId, trucks: 1, rate: 5500 }, "t"); // now L1: no reason needed
    await expect(A.rejectOffer(auctionId, b.transporterId, "why", "t")).rejects.toThrow("already accepted");
    await L.undoAllot((await db.fdAllotment.findFirstOrThrow()).id, "changed", "t");
    await A.rejectOffer(auctionId, b.transporterId, "too high", "t");
    expect(await stage()).toBe("NEW");
  });

  test("many bids at once: one order, no bid lost, no wrong rank", async () => {
    const { a, b, auctionId } = await setup();
    const r = await Promise.allSettled([...Array(5)].flatMap((_, i) => [A.placeBid({ auctionId, ...a, rate: 9000 - i }), A.placeBid({ auctionId, ...b, rate: 8990 - i })]));
    expect(r.some((x) => x.status === "fulfilled")).toBe(true);
    for (const t of [a, b]) {
      const rates = (await db.fdBid.findMany({ where: { transporterId: t.transporterId }, orderBy: { id: "asc" } })).map((x) => x.rate);
      expect(rates).toEqual([...new Set(rates)].sort((x, y) => y - x));
    }
  });

  test("no bid, cancel and remove bid bring the load back", async () => {
    const { a, loadId, auctionId } = await setup();
    await expect(A.startAuctions({ loadIds: [loadId], transporterIds: [a.transporterId] }, "t")).rejects.toThrow("already has an auction");
    await A.placeBid({ auctionId, ...a, rate: 100 });
    await A.voidBid(auctionId, a.transporterId, "typing mistake", "t");
    await A.placeBid({ auctionId, ...a, rate: 10_000 });
    await A.voidBid(auctionId, a.transporterId, "again", "t");
    await A.closeNow(auctionId, "t");
    expect(await stage()).toBe("NEW");
    await A.startAuctions({ loadIds: [loadId], transporterIds: [a.transporterId] }, "t");
    await L.cancelLoad(loadId, "not needed", "t");
    expect([await stage(), await db.fdAuction.count({ where: { status: "OPEN" } })]).toEqual(["CANCELLED", 0]);
  });

  test("WhatsApp switch: off by default, test mode reaches and invites only the test number", async () => {
    const W = await import("../../lib/freight/whatsapp.ts");
    await db.appSetting.deleteMany({ where: { key: "freight_whatsapp" } });
    const all = async () => { const w = await W.whatsapp(); return ["9123835780", "9000000001"].map((m) => W.allowed(w, m)); };
    expect(await all()).toEqual([false, false]);
    await expect(W.sendTest("t")).rejects.toThrow("is off");
    const a = await tp("ALPHA", "9000000001");
    await expect(W.saveWhatsapp({ mode: "test", list: [] }, "t")).rejects.toThrow("test number");
    await expect(W.saveWhatsapp({ mode: "test", list: [{ mobile: "9123835780", name: "", on: true }, { mobile: "12345", name: "", on: true }] }, "t")).rejects.toThrow("10 digits: 12345");
    await W.saveWhatsapp({ mode: "test", list: [{ mobile: "91238 35780", name: "", on: true }] }, "t");
    expect(await all()).toEqual([true, false]);
    expect((await V.startView()).transporters.map((t) => t.name)).toEqual([W.TEST_TRANSPORTER]);
    // several test numbers: one of our own people added as a transporter (OURS) is a test transporter, not in a real auction
    const ours = await tp("OURS", "9000000009");
    await W.saveWhatsapp({ mode: "test", list: [{ mobile: "9123835780", name: "", on: true }, { mobile: "9000000009", name: "", on: true }, { mobile: "9000000008", name: "", on: false }] }, "t");
    expect(W.allowed(await W.whatsapp(), "9000000008")).toBe(false); // off: gets nothing
    await W.saveWhatsapp({ mode: "test", list: [{ mobile: "9123835780", name: "", on: true }, { mobile: "9000000009", name: "", on: true }] }, "t");
    expect([(await W.whatsapp()).tests, W.allowed(await W.whatsapp(), "9000000009")]).toEqual([["9123835780", "9000000009"], true]);
    expect((await V.startView()).transporters.map((t) => t.name).sort()).toEqual(["OURS", W.TEST_TRANSPORTER]);
    expect((await db.fdContact.findUniqueOrThrow({ where: { mobile: "9000000009" } })).transporterId).toBe(ours.transporterId);
    await applyLoads(openLoads([req()]));
    const l = await db.fdLoad.findFirstOrThrow();
    await expect(A.startAuctions({ loadIds: [l.id], transporterIds: [a.transporterId] }, "t")).rejects.toThrow("at least one transporter");
    await expect(W.sendTest("t")).rejects.toThrow("Nothing went out");
    await W.saveWhatsapp({ mode: "on", list: [{ mobile: "9123835780", name: "", on: true }, { mobile: "9000000009", name: "", on: true }] }, "t");
    expect(await all()).toEqual([true, true]);
    expect((await V.startView()).transporters.map((t) => t.name)).toEqual(["ALPHA"]); // OURS has a test number: never in a real auction
    await db.appSetting.deleteMany({ where: { key: "freight_whatsapp" } });
  });

  test("transporter sign-in: one use, 5 tries, and a closed number is signed out", async () => {
    const a = await tp("ALPHA", "9000000001");
    const { code } = await T.issueCode(a.contactId, "t");
    await T.requestCode("9000000001"); // WhatsApp is off: it must not cancel the code just read out
    const token = await T.transporterLogin("9000000001", code);
    await expect(T.transporterLogin("9000000001", code)).rejects.toThrow("wrong or too old");
    expect((await T.transporterByToken(token))?.transporter).toBe("ALPHA");
    const second = (await T.issueCode(a.contactId, "t")).code, bad = second === "000000" ? "000001" : "000000";
    for (let i = 0; i < 5; i++) await expect(T.transporterLogin("9000000001", bad)).rejects.toThrow();
    await expect(T.transporterLogin("9000000001", second)).rejects.toThrow();
    await T.saveTransporter({ id: a.transporterId, name: "ALPHA", trusted: false, active: true, routes: "", truckTypes: "", remarks: "", contacts: [] }, "t");
    expect(await T.transporterByToken(token)).toBeNull();
  });
});
