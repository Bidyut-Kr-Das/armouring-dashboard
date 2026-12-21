import type { Prisma } from "@/lib/generated/prisma/client";
import { changedOutside } from "@/lib/cached";
import { db } from "@/lib/db";
import { phoneKeys } from "@/lib/hr/candidates";
import { jobAuthorized, unauthorized } from "@/lib/tender/sync/job-auth";
import { parseHrMessages, type HrMessage } from "@/lib/webhook/hr";

// HR conversation webhook (user, 21-Dec-26; lib/webhook/hr.ts). Authorization: Bearer JOB_SECRET.
//   POST /api/webhook/hr   body: one message, an array, or { messages: [...] }
// Each message goes to hr_candidate_thread under the candidate named by candidateId, else the one whose contact holds the
// number (its last 10 digits), else whose mail it is; with none it is kept unmatched. A messageId already stored is skipped.

/** The candidate a message belongs to, or null. The newest candidate wins when one number or mail is on several. */
async function candidateOf(m: HrMessage): Promise<bigint | null> {
  if (m.candidateId) return (await db.hrCandidate.findUnique({ where: { id: m.candidateId }, select: { id: true } }))?.id ?? null;
  for (const key of phoneKeys(m.phone)) {
    const [hit] = await db.$queryRaw<{ id: bigint }[]>`
      SELECT c.id FROM hr_candidate c
      WHERE EXISTS (SELECT 1 FROM regexp_split_to_table(coalesce(c.contact, ''), '[\n,;/]+') p WHERE right(regexp_replace(p, '\D', '', 'g'), 10) = ${key})
      ORDER BY c.id DESC LIMIT 1`;
    if (hit) return hit.id;
  }
  if (m.email) return (await db.hrCandidate.findFirst({ where: { email: { equals: m.email, mode: "insensitive" } }, orderBy: { id: "desc" }, select: { id: true } }))?.id ?? null;
  return null;
}

export async function POST(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const parsed = parseHrMessages(await req.json().catch(() => null));
  if ("error" in parsed) return Response.json({ ok: false, error: parsed.error }, { status: 400 });
  try {
    const results: { stored: boolean; candidateId: string | null }[] = [];
    for (const m of parsed.messages) {
      const candidateId = await candidateOf(m);
      const { count } = await db.hrCandidateThread.createMany({
        data: [{ channel: m.channel, direction: m.direction, phone: m.phone, email: m.email, body: m.text, sentAt: m.sentAt, messageId: m.messageId, candidateId, payload: m.payload as Prisma.InputJsonObject }],
        skipDuplicates: true,
      });
      results.push({ stored: count > 0, candidateId: candidateId === null ? null : String(candidateId) }); // stored false: messageId seen before
    }
    if (results.some((r) => r.stored)) changedOutside(); // the table's message counts
    return Response.json({ ok: true, stored: results.filter((r) => r.stored).length, messages: results });
  } catch (e) {
    console.error("[Webhook] hr", e);
    return Response.json({ ok: false, error: "could not save the messages" }, { status: 500 });
  }
}
