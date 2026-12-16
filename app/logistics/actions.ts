"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { prismaDb } from "@/lib/tender/sql";
import { syncTruckSheet } from "@/lib/tender/sync/truck";
import { runLogisticsSync } from "@/lib/tender/sync/logistics";

/**
 * "Refresh and sync" on every logistics page (Puja, 16-Dec-26): the truck requirement sheet now, then the ERP copy. The ERP reader
 * is on the office LAN: where it cannot be reached the truck sheet is still refreshed and the reason is said.
 */
export async function refreshLogisticsAction(): Promise<{ success: boolean; text: string }> {
  if (!(await auth())?.user) return { success: false, text: "Sign in first." };
  const sql = prismaDb(db, 120_000);
  const truck = await syncTruckSheet(sql);
  const truckText = truck.failed.length ? `Truck sheet: ${truck.tabs} tabs copied, failed: ${truck.failed.join(", ")}.` : "Truck sheet refreshed.";
  const erp = await Promise.race([
    runLogisticsSync(sql, db).then((r) => (r.failed.length ? `ERP copy: ${r.tables} of ${r.tables + r.failed.length} tables refreshed (not reached: ${r.failed.join(", ")}).` : "ERP copy refreshed.")),
    new Promise<string>((res) => setTimeout(() => res("ERP copy not reached in time (the ERP reader is on the office network): the last copy is kept."), 45_000)),
  ]).catch((e) => `ERP copy not refreshed: ${e instanceof Error ? e.message : e}.`);
  return { success: truck.failed.length === 0, text: `${truckText} ${erp}` };
}
