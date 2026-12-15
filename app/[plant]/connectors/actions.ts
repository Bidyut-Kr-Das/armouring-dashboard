"use server";

import { changed } from "@/lib/cached";
import { auth } from "@/auth";
import { noSources, PLANTS } from "@/lib/plants";
import { actionDb, actionPlant } from "@/lib/plant-request";
import { syncSources } from "@/lib/cards/load";
import { fullAccess } from "@/lib/access/roles";

/** Sync every connected sheet and SFG now, as the scheduled job does. Data only: no card version is made. The admin and the developers only (user, 15-Dec-26). */
export async function syncNow(): Promise<string | null> {
  const db = await actionDb();
  if (!fullAccess((await auth())?.user?.role)) return "Only the admin or a developer can start a sync. Sign in again.";
  const plant = await actionPlant();
  if (!PLANTS[plant].sources) return noSources(plant);
  try {
    await syncSources(db);
  } catch (e) {
    // The sheets may still have been read and stored before the cards failed: show the new times anyway.
    changed();
    return (e as Error).message;
  }
  changed();
  return null;
}

