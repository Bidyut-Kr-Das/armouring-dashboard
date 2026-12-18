"use server";

import { changed } from "@/lib/cached";
import { auth } from "@/auth";
import { noSources, PLANTS } from "@/lib/plants";
import { actionDb, actionPlant } from "@/lib/plant-request";
import { syncSources } from "@/lib/cards/load";
import { readSfg } from "@/lib/cards/clone";
import { syncPolyPark } from "@/lib/dhulagori/polypark-sync";
import { syncAll } from "@/lib/dhulagori/sync";
import { db as kgpDb } from "@/lib/db";
import { fullAccess } from "@/lib/access/roles";
import { runClub } from "@/lib/club/run";
import { offConnectors, setConnector } from "@/lib/connectors";

/** Sync every connected sheet and SFG now, as the scheduled job does. Data only: no card version is made. The admin and the developers only (user, 15-Dec-26). */
export async function syncNow(): Promise<string | null> {
  const db = await actionDb();
  if (!fullAccess((await auth())?.user?.role)) return "Only the admin or a developer can start a sync. Sign in again.";
  const plant = await actionPlant();
  // Poly Park: the same sync as npm run sync:polypark (user, 15-Dec-26), and the ERP / Grid pull.
  if (plant === "dhulagori") {
    try {
      const c = await readSfg();
      if (!c) return "SFG_DATA_API_URL is not set.";
      await syncPolyPark(db, c, { cards: true });
      await syncAll(kgpDb); // ERP / Grid runs are kept in Kharagpur's database (lib/dhulagori/sync.ts)
    } catch (e) {
      changed();
      return (e as Error).message;
    }
    changed();
    return null;
  }
  if (!PLANTS[plant].sources) return noSources(plant);
  try {
    await syncSources(db);
    // As the scheduled job: the Club & Run connector lots the new orders (proposals only; the MD approves).
    if (!(await offConnectors()).includes("club-run")) await runClub(db, "sync now");
  } catch (e) {
    // The sheets may still have been read and stored before the cards failed: show the new times anyway.
    changed();
    return (e as Error).message;
  }
  changed();
  return null;
}


/** One connector's On / Off cell on the Sync jobs tab (user, 18-Dec-26). The admin and the developers only. Returns an error or null. */
export async function saveConnector(key: string, column: string, value: string): Promise<string | null> {
  const user = (await auth())?.user;
  if (!fullAccess(user?.role)) return "Only the admin or a developer can switch a connector.";
  if (column !== "state" || (value !== "On" && value !== "Off")) return "Choose On or Off.";
  try {
    await setConnector(key, value === "On", user?.email ?? "unknown");
  } catch (e) {
    return (e as Error).message;
  }
  changed();
  return null;
}
