import { jobAuthorized, unauthorized } from "@/lib/tender/sync/job-auth";
import { connection } from "next/server";
import { changedOutside } from "@/lib/cached";
import { switchedOff } from "@/lib/connectors";
import { db } from "@/lib/db";
import { readMailMapping } from "@/lib/flow/sources/mail-trail";
import { storeSource, type MailKeyType, type MailTrailRow } from "@/lib/flow/store";

// GET /api/jobs/mail-trail: the per-order mail trail copied from the sheet "Mail Documents – Mapping Guideline" (tab MAPPING)
// into flow_mail_trail every hour (Puja, 23-Dec-26: "automate"). Until now it was copied only when someone ran
// `npm run flow:sync mailTrail` on the office LAN machine. Called by Vercel Cron (vercel.json).
// Only the MAPPING part: the SFG documents (bal_mc_docs, sample_docs) are LAN only and stay with the office run of
// scripts/flow-sync.ts. So this read is partial: rows it does not give (SFG rows, rows dropped from the sheet) are not
// marked gone here; the full office run still does that.
export const maxDuration = 300;

const KIND: Record<string, MailKeyType> = { contract: "contract", quotation: "quotation", mc: "mc", offer: "offer", di: "di", productionOrder: "prod_order", docket: "docket", partyOrder: "party_order", party: "party" };

export async function GET(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const off = await switchedOff("mail-trail");
  if (off) return off;
  await connection(); // never at build time
  try {
    const mapping = await readMailMapping();
    const rows: MailTrailRow[] = mapping.flatMap((r) =>
      KIND[r.keyType] ? [{ orderKey: r.orderKey, keyType: KIND[r.keyType], mailDate: r.mailDate, subject: r.subject, sender: r.from, docType: r.docType, fileName: r.fileName, status: r.status, link: r.link, driveLink: r.driveLink, source: r.source }] : [],
    );
    const res = await storeSource(db, "mailTrail", rows, { partial: true });
    if (res.ok) changedOutside();
    return Response.json({ ok: res.ok, rows: res.rows, added: res.added, changed: res.changed, problem: res.problem }, { status: res.ok ? 200 : 500 });
  } catch (err) {
    console.error("[MailTrail]", err);
    await storeSource(db, "mailTrail", { problem: err instanceof Error ? err.message : String(err) }).catch(() => {});
    return Response.json({ ok: false, error: "sync failed" }, { status: 500 });
  }
}
