import type { ReactNode } from "react";
import { after } from "next/server";
import { Empty } from "@/components/ui/feedback";
import { db } from "@/lib/db";
import { prismaDb } from "@/lib/tender/sql";
import { lastLogisticsSync } from "@/lib/tender/sync/logistics";
import { lastTruckSync, syncTruckSheet } from "@/lib/tender/sync/truck";
import { JobButton } from "../enquiry/docket/_edit";
import { refreshLogisticsAction } from "./actions";

// laser-tender app/logistics/page.tsx:52-54: the rules every logistics page follows.
const NOTE =
  "ERP and truck requirement sheet as last synced (read only). Laser books on FOR or freight in price; customer on EX without freight; a requisition means Laser is booking. " +
  "Truck needed = requisition date, else due date (Sundays and Laser holidays skipped; in-transit days not in any feed yet). Book by = the working day before. " +
  "Gaps go to: requisition by, then Nilanjana, then Puja. Shown here only; nothing is sent.";
const AUTO_MS = 30 * 60_000; // the truck sheet is copied again by itself when a logistics page is opened and the copy is older than this
const ist = (d: Date | null) => (d ? d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) : "never");

/** The rules and both copy times, for the info button beside the page title (user, 16-Dec-26: only the button stays on the page). */
export async function LogisticsInfo() {
  const [synced, truck] = [await lastLogisticsSync(db), await lastTruckSync(prismaDb(db))];
  return (
    <>
      <span className="mt-2 block">{NOTE}</span>
      <span className="mt-2 block">Truck sheet copied {ist(truck)} · ERP copy {ist(synced)} · the truck sheet refreshes by itself when older than 30 min</span>
    </>
  );
}

/** A logistics page: the sync button (top centre), then its table; until the ERP copy has run once, a note instead. */
export async function LogisticsGate({ children }: { children: ReactNode }) {
  const [synced, truck] = [await lastLogisticsSync(db), await lastTruckSync(prismaDb(db))];
  if (!truck || Date.now() - truck.getTime() > AUTO_MS)
    after(async () => {
      const last = await lastTruckSync(prismaDb(db));
      if (last && Date.now() - last.getTime() < AUTO_MS) return; // the Freight auction page has just copied it
      try { await syncTruckSheet(prismaDb(db, 120_000)); } catch (e) { console.error("[truck sheet auto]", e); }
    });
  return (
    <>
      <div className="flex justify-center">
        <JobButton label="Refresh and sync" busy="Syncing…" run={refreshLogisticsAction} reload />
      </div>
      {synced ? children : <Empty>No logistics data yet: run the logistics sync (the daily job also does it), then reload this page.</Empty>}
    </>
  );
}
