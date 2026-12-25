import { jobAuthorized, unauthorized } from "@/lib/tender/sync/job-auth";
import { connection } from "next/server";
import { changedOutside } from "@/lib/cached";
import { db } from "@/lib/db";
import { switchedOff } from "@/lib/connectors";
import { readContractPlans } from "@/lib/flow/sources/contract-cost";
import { storeSource } from "@/lib/flow/store";
import { runGsheetsSync } from "@/lib/tender/sync/gsheets";
import { prismaDb } from "@/lib/tender/sql";

// GET /api/jobs/sheets-sync: every Google Sheet of lib/tender/sync/sheets.config.json copied once a day (user, 23-Dec-26), called by
// Vercel Cron (vercel.json). Until now the copy ran only when someone started it by hand, last on 17-Dec-26. Like /api/jobs/market-awards
// it takes no input and returns only counts. Only this step of the tender daily job: the others allocate, recost or need the office LAN.
export const maxDuration = 300;

export async function GET(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const off = await switchedOff("sheets-sync");
  if (off) return off;
  await connection(); // never at build time
  try {
    // Sales contract's VA % (Power BI Master Data sheet), first: short, and on its own - a failed read keeps the last copy.
    const va = await storeSource(db, "contractPlans", await readContractPlans().catch((e) => ({ problem: e instanceof Error ? e.message : String(e) })));
    const r = await runGsheetsSync(prismaDb(db, 300_000), "all");
    changedOutside();
    return Response.json({ ok: va.ok && !r.failed.length, tabs: r.tabs, failed: [...r.failed, ...(va.ok ? [] : ["contract VA %"])] });
  } catch (err) {
    console.error("[SheetsSync]", err);
    return Response.json({ ok: false, error: "sync failed" }, { status: 500 });
  }
}
