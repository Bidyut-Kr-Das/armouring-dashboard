import { createHash, timingSafeEqual } from "node:crypto";
import { Prisma } from "@/lib/generated/prisma/client";
import { plantToday } from "@/lib/club/load";
import { db } from "@/lib/db";
import { dueBills, reminderOn, reminders, REMINDER_SETTING } from "@/lib/dist/reminder";

// Distribution Projects daily reminder (guide phase P1; MD mail 14-Dec-26), for the outside scheduler with
// Authorization: Bearer JOB_SECRET:
//   GET  /api/jobs/dist-reminder   the mails that would go now, per owner – nothing is sent.
//   POST /api/jobs/dist-reminder   sends them, only while the setting dist_reminder is { enabled: true } (off until the
//                                  admin switches it on from Bill follow-up); once a day per owner; each one logged in dist_change.
export const maxDuration = 120;

const hash = (s: string) => createHash("sha256").update(s).digest();
function authorized(req: Request) {
  const secret = process.env.JOB_SECRET;
  const given = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  return !!secret && !!given && timingSafeEqual(hash(given), hash(secret));
}

export async function GET(req: Request) {
  if (!authorized(req)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const today = plantToday();
  return Response.json({ ok: true, sent: 0, preview: reminders(await dueBills(db, today), today) });
}

export async function POST(req: Request) {
  if (!authorized(req)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  if (!reminderOn((await db.setting.findUnique({ where: { key: REMINDER_SETTING } }))?.value)) return Response.json({ ok: true, sent: 0, reason: "The daily reminder is switched off (Distribution projects → Bill follow-up)." });
  const today = plantToday();
  const key = (ownerUserId: string) => `${today}|${ownerUserId}`;
  const already = new Set((await db.$queryRaw<{ key: string }[]>(Prisma.sql`SELECT key FROM dist_change WHERE tbl = 'reminder' AND field = 'sent' AND key LIKE ${`${today}|%`}`)).map((r) => r.key));
  const { sendMail } = await import("@/lib/tender/price-move");
  const results: { to: string; bills: number; ok: boolean; detail: string }[] = [];
  for (const m of reminders(await dueBills(db, today), today).filter((x) => !already.has(key(x.ownerUserId)))) {
    try {
      const messageId = await sendMail({ to: m.to, cc: "", subject: m.subject, body: m.body, ref: `dist-reminder-${key(m.ownerUserId)}` });
      await db.$executeRaw(Prisma.sql`INSERT INTO dist_change ("by", tbl, key, field, old_value, new_value) VALUES ('daily reminder', 'reminder', ${key(m.ownerUserId)}, 'sent', NULL, ${`${m.bills} bills to ${m.to} (${messageId})`})`);
      results.push({ to: m.to, bills: m.bills, ok: true, detail: messageId });
    } catch (e) {
      results.push({ to: m.to, bills: m.bills, ok: false, detail: (e as Error).message });
    }
  }
  const ok = results.every((r) => r.ok);
  return Response.json({ ok, sent: results.filter((r) => r.ok).length, results }, { status: ok ? 200 : 502 });
}
