import { connection } from "next/server";
import { changedOutside } from "@/lib/cached";
import { switchedOff } from "@/lib/connectors";
import { db } from "@/lib/db";
import { autoAppClient, autoAppStep } from "@/lib/tender-desk/auto-app-run";
import { jobAuthorized, unauthorized } from "@/lib/tender/sync/job-auth";

// GET /api/jobs/tender-auto-app: the automatic APP of the tender desk (user, 24-Dec-26; lib/tender-desk/auto-app.ts), called
// by Vercel Cron (vercel.json). Claude reads the tenders the AI marked relevant whose APP is not decided; a fixed rule sets
// APP to Yes or No, or leaves the tender to a person. Like /api/jobs/tender-winners it takes no input and returns only
// counts. Switched on and off on the Connectors page; it starts switched off.
//   GET ...?preview=1 with Authorization: Bearer JOB_SECRET: the verdicts it would give now, each with its reason and
//   what was read; nothing is written (Claude is still asked).
export const maxDuration = 300;

export async function GET(req: Request) {
  await connection(); // never at build time
  const preview = new URL(req.url).searchParams.has("preview");
  if (preview && !jobAuthorized(req)) return unauthorized();
  // The preview writes nothing, so it also answers while the job is switched off: that is how it is looked at before it is switched on.
  const off = preview ? null : await switchedOff("tender-auto-app");
  if (off) return off;
  try {
    const r = await autoAppStep(db, autoAppClient(), { dryRun: preview, max: preview ? 10 : 25 });
    if (!preview && r.yes + r.no > 0) changedOutside();
    const { rows, ...counts } = r;
    return Response.json(preview ? { ok: true, preview: true, ...counts, rows } : { ok: true, ...counts });
  } catch (err) {
    console.error("[AutoAPP]", err);
    return Response.json({ ok: false, error: "run failed" }, { status: 500 });
  }
}
