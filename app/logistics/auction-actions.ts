"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { canWrite } from "@/lib/access/pages";
import { addTruck, allot, cancelLoad, clearSheetNotice, removeTruck, saveFo, undoAllot } from "@/lib/freight/allot";
import { addTime, cancelAuction, closeNow, editLoad, rejectOffer, setRate, startAuctions, voidBid } from "@/lib/freight/auction";
import { FreightError } from "@/lib/freight/rules";
import { issueCode, saveTransporter } from "@/lib/freight/transporters";
import { mayRunSwitch, MODES, saveWhatsapp, sendMessages, sendTest, sendTestEmail, type Message } from "@/lib/freight/whatsapp";

// Every change on /logistics/auction: whoever may change the Logistics pages (the admin, the developers and the Logistics role).
export type Result<T = null> = { ok: true; data: T } | { ok: false; error: string };

async function act<S extends z.ZodType, T>(schema: S, raw: unknown, run: (input: z.output<S>, actor: string) => Promise<T>, fullOnly = false): Promise<Result<T>> {
  const user = (await auth())?.user;
  if (fullOnly && !(await mayRunSwitch(user))) return { ok: false, error: "Only the admin, the developers and the freight auction admins may change WhatsApp." };
  if (!canWrite(user, "/logistics")) return { ok: false, error: "View only: you can open this page but not change it." };
  const p = schema.safeParse(raw);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check what you wrote." };
  try {
    const data = await run(p.data, user!.name || user!.email || "Staff");
    refresh();
    return { ok: true, data };
  } catch (e) {
    if (e instanceof FreightError) return { ok: false, error: e.message };
    console.error("[freight auction]", e);
    return { ok: false, error: "Could not save. Try again." };
  }
}
const send = (messages: Message[]) => after(() => sendMessages(messages));

const id = z.number().int().positive();
const reason = z.string().trim().min(3, "Write the reason.").max(300);

export async function startAuction(raw: unknown) {
  const schema = z.object({
    loadIds: z.array(id).min(1, "Choose at least one load.").max(50), transporterIds: z.array(id).min(1, "Choose at least one transporter.").max(300),
    startInMin: z.number("Write the start time in minutes.").int().min(0).max(1440), gapMin: z.number("Write the gap in minutes.").int().min(0).max(60),
    durationMin: z.number("Write the duration in minutes.").int().min(5, "An auction runs for at least 5 minutes.").max(1440),
    dates: z.record(z.string(), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Write the requirement date of every chosen load.")).optional(),
  });
  return act(schema, raw, async (b, actor) => {
    const r = await startAuctions(b, actor);
    send(r.messages);
    return { started: r.started, invited: r.invited };
  });
}

export async function closeAuctionNow(auctionId: number) {
  return act(id, auctionId, async (a, actor) => { await closeNow(a, actor); return null; });
}
export async function addAuctionTime(raw: unknown) {
  return act(z.object({ auctionId: id, minutes: z.number("Write the minutes.").int().min(1).max(240), reason }), raw, async (b, actor) => { await addTime(b.auctionId, b.minutes, b.reason, actor); return null; });
}
export async function cancelAuctionAction(raw: unknown) {
  return act(z.object({ auctionId: id, reason }), raw, async (b, actor) => { await cancelAuction(b.auctionId, b.reason, actor); return null; });
}
export async function removeBid(raw: unknown) {
  return act(z.object({ auctionId: id, transporterId: id, reason }), raw, async (b, actor) => { await voidBid(b.auctionId, b.transporterId, b.reason, actor); return null; });
}
const text = (max: number) => z.string().trim().max(max);
export async function editLoadAction(raw: unknown) {
  const schema = z.object({
    loadId: id, requiredDate: text(40), urgency: text(60), loading: text(200).min(1, "Write the loading place."), loadingAddress: text(1000), unloading: text(200), unloadingAddress: text(1000),
    trucksNeeded: z.number("Write the number of trucks.").int().min(1, "At least 1 truck.").max(99), truckType: text(120), dalaLength: text(60), weightMt: text(60), item: text(1000), drums: text(60), drumType: text(120), drumSize: text(200), weightPerDrum: text(120),
  });
  return act(schema, raw, async ({ loadId, ...b }, actor) => { await editLoad(loadId, b, actor); return null; });
}
export async function setRateAction(raw: unknown) {
  const schema = z.object({ auctionId: id, transporterId: id, rate: z.number("Write the price.").int("Write the price in whole rupees.").min(1, "Write the price.").max(10_000_000), trucks: z.number("Write the number of trucks.").int().min(1).max(99), reason });
  return act(schema, raw, async (b, actor) => { await setRate(b, actor); return null; });
}
export async function rejectOfferAction(raw: unknown) {
  return act(z.object({ auctionId: id, transporterId: id, reason }), raw, async (b, actor) => { await rejectOffer(b.auctionId, b.transporterId, b.reason, actor); return null; });
}
export async function allotLoad(raw: unknown) {
  const schema = z.object({ loadId: id, transporterId: id, trucks: z.number("Write the number of trucks.").int().min(1).max(99), rate: z.number("Write the rate.").int("Write the rate in whole rupees.").min(1).max(10_000_000), reason: z.string().max(300).default("") });
  return act(schema, raw, async (b, actor) => { send(await allot(b, actor)); return null; });
}
export async function undoAllotment(raw: unknown) {
  return act(z.object({ allotmentId: id, reason }), raw, async (b, actor) => { await undoAllot(b.allotmentId, b.reason, actor); return null; });
}
export async function saveFoAction(raw: unknown) {
  return act(z.object({ allotmentId: id, foNo: z.string().trim().min(3, "Write the FO number.").max(40) }), raw, async (b, actor) => { await saveFo(b.allotmentId, b.foNo, actor); return null; });
}
export async function addTruckAction(raw: unknown) {
  return act(z.object({ allotmentId: id, truckNo: z.string().max(20), driverMobile: z.string().max(20) }), raw, async (b, actor) => { await addTruck(b, actor); return null; });
}
export async function removeTruckAction(raw: unknown) {
  return act(z.object({ placementId: id, reason }), raw, async (b, actor) => { await removeTruck(b.placementId, b.reason, actor); return null; });
}
export async function cancelLoadAction(raw: unknown) {
  return act(z.object({ loadId: id, reason }), raw, async (b, actor) => { await cancelLoad(b.loadId, b.reason, actor); return null; });
}
export async function sheetNoticeSeen(loadId: number) {
  return act(id, loadId, async (l, actor) => { await clearSheetNotice(l, actor); return null; });
}
export async function saveTransporterAction(raw: unknown) {
  const schema = z.object({
    id: id.optional(), name: z.string().trim().min(2, "Write the transporter's name.").max(120), trusted: z.boolean(), active: z.boolean(),
    routes: z.string().max(500), truckTypes: z.string().max(300), remarks: z.string().max(500), contacts: z.array(z.object({ name: z.string().max(80), mobile: z.string().max(20), email: z.string().max(120) })).max(10),
  });
  return act(schema, raw, saveTransporter);
}
/** The WhatsApp switch: the admin and the developers only. */
export async function saveWhatsappAction(raw: unknown) {
  return act(z.object({ mode: z.enum(MODES), list: z.array(z.object({ mobile: z.string().max(20), name: z.string().max(60), on: z.boolean() })).max(20) }), raw, async (b, actor) => { await saveWhatsapp(b, actor); return null; }, true);
}
export async function sendTestAction() {
  return act(z.null(), null, (_, actor) => sendTest(actor), true);
}
/** A test email to any address: whoever may change Logistics (user, 23-Dec-26). */
export async function sendTestEmailAction(to: string) {
  return act(z.string().max(200), to, (address, actor) => sendTestEmail(address, actor));
}
export async function issueLoginCode(contactId: number) {
  return act(id, contactId, issueCode);
}
