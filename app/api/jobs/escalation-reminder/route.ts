import { connection } from "next/server";
import { jobAuthorized, unauthorized } from "@/lib/tender/sync/job-auth";
import { switchedOff } from "@/lib/connectors";
import { sendPoReminders } from "@/lib/drum-purchase/po-notify";
import { sendDailyList } from "@/lib/drum-purchase/daily-list";

// GET /api/jobs/escalation-reminder: the day's reminders of late drum POs escalated and not confirmed (user, 22/23-Dec-26),
// by mail and WhatsApp to each level's person (lib/drum-purchase/po-notify.ts), as the switch on Masters > Escalation
// matrix allows. Called by Vercel Cron (vercel.json) at 10:00 India time; like /api/jobs/sheets-sync it takes no input and
// returns only counts. Once a day per level, and only between 9 am and 7 pm India time: a stray call sends nothing more.
// With them goes the purchase person's daily drum purchase list (guide of 23-Dec-26: not approved, not ordered, PO awaited,
// late; lib/drum-purchase/daily-list.ts), once a day to each person of the drum purchase settings, through the same switch.
//   GET ...?preview=1 with Authorization: Bearer JOB_SECRET: the reminders that would go now, with their text; nothing is sent.
export const maxDuration = 120;

export async function GET(req: Request) {
  const off = await switchedOff("escalation-reminder");
  if (off) return off;
  await connection(); // never at build time
  if (new URL(req.url).searchParams.has("preview")) {
    if (!jobAuthorized(req)) return unauthorized();
    return Response.json({ ok: true, sent: 0, preview: await sendPoReminders({ dryRun: true }), dailyList: await sendDailyList({ dryRun: true }) });
  }
  const hour = new Date(Date.now() + 5.5 * 3_600_000).getUTCHours();
  if (hour < 9 || hour >= 19) return Response.json({ ok: true, reminders: 0, reason: "Reminders go between 9 am and 7 pm India time." });
  // Each on its own: a failed list does not hold the reminders back, nor the other way round.
  const [r, list] = await Promise.allSettled([sendPoReminders(), sendDailyList()]);
  if (r.status === "rejected") console.error("[escalation reminder]", r.reason);
  if (list.status === "rejected") console.error("[daily drum list]", list.reason);
  const ok = r.status === "fulfilled" && list.status === "fulfilled";
  return Response.json(
    {
      ok,
      ...(r.status === "fulfilled" ? { reminders: r.value.length, pos: r.value.reduce((a, x) => a + x.pos, 0) } : { error: "reminder failed" }),
      dailyList: list.status === "fulfilled" ? list.value.map((x) => x.result) : "daily list failed",
    },
    { status: ok ? 200 : 500 },
  );
}
