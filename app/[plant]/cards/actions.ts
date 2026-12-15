"use server";

import { changed } from "@/lib/cached";
import { redirect } from "next/navigation";
import { cardEditUser } from "@/lib/cards/edit-guard";
import { actionDb, actionPlant } from "@/lib/plant-request";
import { buildCards } from "@/lib/cards/load";
import { SFG_PICK_DAYS } from "@/lib/cards/snapshot";
import { noSources, PLANTS } from "@/lib/plants";
import { makePpCards } from "@/lib/dhulagori/make-cards";
import { raiseAllAutoIndents } from "@/lib/drum-purchase/auto";

/** Syncs every source table and stores a new version of the cards from that data. Returns the reason when it cannot. */
export async function regenerateCards(_prev: string | null, input: { note?: string; name?: string; sfgAt?: string | null }): Promise<string | null> {
  const user = await cardEditUser("Sign in to make a new version of the cards.");
  if (typeof user === "string") return user; // signed out, or the view-only "cards" role
  const db = await actionDb();
  const plant = await actionPlant();
  // A chosen SFG time must lie in the last SFG_PICK_DAYS days (a minute of clock slack ahead).
  const sfgAt = input?.sfgAt ? new Date(input.sfgAt) : undefined;
  if (sfgAt && (Number.isNaN(sfgAt.getTime()) || sfgAt.getTime() > Date.now() + 60_000 || sfgAt.getTime() < Date.now() - SFG_PICK_DAYS * 86_400_000))
    return `Pick a time in the last ${SFG_PICK_DAYS} days.`;
  // Poly Park: the cards come from its HT plan (Puja, 12-Dec-26), on the same templates as Kharagpur. The button always
  // makes a new version, even on an unchanged plan: the user may want the latest SFG read (user, 15-Dec-26).
  if (plant === "dhulagori") {
    try {
      const r = await makePpCards(db, user.email ?? user.name ?? "signed-in user", undefined, { at: sfgAt, force: true });
      if (r.issue) await raiseAllAutoIndents(); // drum indents follow the new plan (never throws)
      changed();
    } catch (e) {
      return (e as Error).message;
    }
    redirect(`/${plant}/cards/production`);
  }
  if (!PLANTS[plant].sources) return noSources(plant);
  try {
    await buildCards(db, { note: String(input?.note ?? "").slice(0, 500), name: String(input?.name ?? "").slice(0, 80), sfgAt, by: user.email ?? user.name ?? "signed-in user" });
    await raiseAllAutoIndents(); // drum indents follow the new plan (never throws)
  } catch (e) {
    // The sheets may still have been read and stored before the cards failed.
    changed();
    return (e as Error).message;
  }
  changed();
  redirect(`/${plant}/cards/production`); // the new revision is the latest
}

/** The issue is confirmed: its pages stop printing the review mark. */
export async function confirmIssue(id: number) {
  const user = await cardEditUser("Sign in to confirm the issue.");
  if (typeof user === "string") throw new Error(user); // signed out, or the view-only "cards" role
  const db = await actionDb();
  if (PLANTS[await actionPlant()].status === "demo") throw new Error("Demo plant: cards are not issued.");
  if (!Number.isInteger(id)) return;
  // A withdrawn card is never issued.
  const one = await db.cardIssue.findUnique({ where: { id }, select: { checks: true } });
  if ((one?.checks as { withdrawn?: unknown } | null)?.withdrawn) throw new Error("This card was withdrawn: it cannot be confirmed.");
  // An imported card (scripts/import-card-no2.ts) is read-only: it stays as issued.
  // issuedBy is null on cards made by the button or script; SQL NOT on null matches nothing, so null is listed apart.
  await db.cardIssue.updateMany({ where: { id, OR: [{ issuedBy: null }, { NOT: { issuedBy: { startsWith: "Imported:" } } }] }, data: { review: false } });
  changed();
}
