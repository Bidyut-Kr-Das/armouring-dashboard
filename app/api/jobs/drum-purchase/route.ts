import { jobAuthorized, unauthorized } from "@/lib/tender/sync/job-auth";
import { changedOutside } from "@/lib/cached";
import { dbFor } from "@/lib/db";
import { plantToday } from "@/lib/club/load";
import { syncDrumStock } from "@/lib/drum-purchase/erp-stock";
import { syncDrumProduction } from "@/lib/drum-purchase/production";
import { syncDrumPos } from "@/lib/drum-purchase/po";
import { syncOrderDrums } from "@/lib/drum-purchase/order-drums";
import { NOT_RAISED, raiseAllAutoIndents } from "@/lib/drum-purchase/auto";
import { sendFlagMail } from "@/lib/drum-purchase/flag-mail";
import { runAutoMatch } from "@/lib/drum-purchase/orders-write";
import { switchedOff } from "@/lib/connectors";

// Drum purchase job (Puja, 12-Dec-26), for the outside scheduler with Authorization: Bearer JOB_SECRET:
//   POST /api/jobs/drum-purchase             ERP stock + drum production movements (SFG Data API, LAN, read only), the
//                                            drum PO lines (Power BI purchase history) with their GRNs, the match of
//                                            those GRNs to the arrivals typed in on Purchase > Drum receipts, the
//                                            drum and outer legging flag per contract + item (the Samrat sheet), then
//                                            the system drum indents (raised / updated / withdrawn, sent for approval).
//   POST /api/jobs/drum-purchase?mail=weekly the same, then the weekly consolidated mail of production-entry flags to the
//                                            settings' flagMailTo (MD, Sambhu); sends at most once in 6 days.
//   GET  ...?mail=preview                    the mail that would go now, not sent. GET without it: credential probe.
export const maxDuration = 300;

export async function GET(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  if (new URL(req.url).searchParams.get("mail") !== "preview") return Response.json({ ok: true, auth: "ok" });
  return Response.json({ ok: true, preview: await sendFlagMail({ today: plantToday(), dryRun: true }) });
}

export async function POST(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const off = await switchedOff("drum-purchase");
  if (off) return off;
  const base = process.env.SFG_DATA_API_URL?.replace(/\/?$/, "/");
  const results: { step: string; ok: boolean; detail: unknown }[] = [];
  const step = async (name: string, f: () => Promise<unknown>) => {
    try {
      results.push({ step: name, ok: true, detail: await f() });
    } catch (e) {
      results.push({ step: name, ok: false, detail: (e as Error).message });
    }
  };
  if (base) {
    await step("erp stock", () => syncDrumStock(dbFor("kgp"), base));
    await step("drum production", () => syncDrumProduction(dbFor("kgp"), base));
    await step("drum PO lines", () => syncDrumPos(dbFor("kgp"), base));
    // The new GRN lines are matched to the arrivals typed in (same PO, item and quantity), so neither counts twice.
    await step("GRN match", () => runAutoMatch());
  } else results.push({ step: "erp", ok: false, detail: "SFG_DATA_API_URL not set: ERP not read, last snapshot used" });
  // A Google Sheet, not the LAN: contracts added and outer legging flags changed since the last read (Requirement > Outer leggings).
  await step("drum per contract", () => syncOrderDrums(dbFor("kgp")));
  await step("system indents", async () => {
    const said = await raiseAllAutoIndents();
    if (said.includes(NOT_RAISED)) throw new Error(said); // a plant that failed fails the step (it was reported ok before)
    return said;
  });
  if (new URL(req.url).searchParams.get("mail") === "weekly") await step("weekly mail", () => sendFlagMail({ today: plantToday() }));
  changedOutside();
  const ok = results.every((r) => r.ok);
  return Response.json({ ok, results }, { status: ok ? 200 : 500 });
}
