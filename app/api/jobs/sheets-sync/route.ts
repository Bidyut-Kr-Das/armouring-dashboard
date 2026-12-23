import { connection } from "next/server";
import { changedOutside } from "@/lib/cached";
import { db } from "@/lib/db";
import { switchedOff } from "@/lib/connectors";
import { runGsheetsSync } from "@/lib/tender/sync/gsheets";
import { prismaDb } from "@/lib/tender/sql";

// GET /api/jobs/sheets-sync: every Google Sheet of lib/tender/sync/sheets.config.json copied once a day (user, 23-Dec-26), called by
// Vercel Cron (vercel.json). Until now the copy ran only when someone started it by hand, last on 17-Dec-26. Like /api/jobs/market-awards
// it takes no input and returns only counts. Only this step of the tender daily job: the others allocate, recost or need the office LAN.
export const maxDuration = 300;

export async function GET() {
  const off = await switchedOff("sheets-sync");
  if (off) return off;
  await connection(); // never at build time
  try {
    const r = await runGsheetsSync(prismaDb(db, 300_000), "all");
    changedOutside();
    return Response.json({ ok: !r.failed.length, tabs: r.tabs, failed: r.failed });
  } catch (err) {
    console.error("[SheetsSync]", err);
    return Response.json({ ok: false, error: "sync failed" }, { status: 500 });
  }
}
