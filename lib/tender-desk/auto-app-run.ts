// The job of the automatic APP (the rule and what Claude is asked are in auto-app.ts): the tenders to read, one call to
// Claude each, the rule, and what is written. Server only.
//   Read: tenders the AI marked relevant, with APP and APM not decided and the deadline not passed, newest first.
//   Written: tender_auto_app (what was read, the verdict, its reason: shown on Decide beside APP), and, for a Yes or
//   a No, the tender's APP with a line in the activity log under "Auto APP". APP is written only while it is still
//   not decided, so a person's decision is never overwritten.
import Anthropic from "@anthropic-ai/sdk";
import type { PrismaClient } from "../generated/prisma/client.ts";
import { askFacts, AUTO_APP_ACTOR, AUTO_APP_MODEL, seenOf, systemPrompt, tenderText, verdictOf, type AutoAppClient, type Facts, type Verdict } from "./auto-app.ts";

/** Claude with the app's key; null when the key is not set (the job then reads nothing). */
export const autoAppClient = (): AutoAppClient | null => (process.env.CLAUDE_API_KEY ? new Anthropic({ apiKey: process.env.CLAUDE_API_KEY }) : null);

export type AutoAppRow = { id: number; referenceNo: string; verdict: Verdict["verdict"]; note: string; applied: boolean; facts: Facts | null };
/** `waiting`: tenders still to read after this run; `stopped`: why the run ended early, in words. */
export type AutoAppResult = { toRead: number; read: number; yes: number; no: number; left: number; waiting: number; stopped: string | null; rows: AutoAppRow[] };

const SELECT = { id: true, referenceNo: true, tenderType: true, organization: true, tenderBrief: true, itemCategory: true, quantity: true, totalQuantity: true, boqTitle: true, boqSummary: true, category: true, subCategory: true, value: true } as const;

/** Laser's item list by schedule, for the instructions: the same text every run while the list does not change, so it stays cached. */
export async function itemSchedules(db: PrismaClient) {
  const g = await db.items.groupBy({ by: ["itemSchedule"], _count: { _all: true } });
  return g.map((x) => ({ name: x.itemSchedule.trim(), items: x._count._all })).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * One run: up to `max` tenders, until `budgetMs` is used. `dryRun`: Claude is asked and the verdicts come back, nothing
 * is written. A failure of the API ends the run (the tenders wait for the next one); what was read before it is kept.
 */
export async function autoAppStep(db: PrismaClient, client: AutoAppClient | null, o: { max?: number; budgetMs?: number; dryRun?: boolean; now?: Date } = {}): Promise<AutoAppResult> {
  const t0 = Date.now();
  const tenders = await db.tenderMerged.findMany({
    where: { app: "NOT_DECIDED", apm: "NOT_DECIDED", aiRelevanceValid: true, deleteRequestedAt: null, deadline: { gte: o.now ?? new Date() } },
    orderBy: { id: "desc" },
    select: SELECT,
    take: 1000,
  });
  const seen = new Map((await db.tenderAutoApp.findMany({ where: { tenderId: { in: tenders.map((t) => t.id) } }, select: { tenderId: true, seen: true } })).map((a) => [a.tenderId, a.seen]));
  // A tender already read is read again only when its text has changed (a corrigendum, or the parsed document came in).
  const todo = tenders.map((t) => ({ t, ...tenderText(t) })).map((x) => ({ ...x, seen: seenOf(x.text) })).filter((x) => seen.get(x.t.id) !== x.seen);
  const res: AutoAppResult = { toRead: todo.length, read: 0, yes: 0, no: 0, left: 0, waiting: todo.length, stopped: null, rows: [] };
  if (!todo.length) return res;
  if (!client) return { ...res, stopped: "CLAUDE_API_KEY is not set" };
  const system = systemPrompt(await itemSchedules(db));
  for (const x of todo.slice(0, o.max ?? 25)) {
    if (Date.now() - t0 > (o.budgetMs ?? 240_000)) {
      res.stopped = "time for this run is used";
      break;
    }
    let facts: Facts | null;
    try {
      facts = await askFacts(client, system, x.text);
    } catch (e) {
      if (!(e instanceof Anthropic.APIError)) throw e;
      // Most specific first: what a person can act on is said in words.
      res.stopped = e instanceof Anthropic.AuthenticationError ? "the Claude key was refused" : e instanceof Anthropic.RateLimitError ? "Claude's rate limit was reached" : `Claude answered with an error (${e.status ?? "no connection"})`;
      console.error("[AutoAPP]", x.t.referenceNo, e.message);
      break;
    }
    const v: Verdict = !facts ? { verdict: "LEAVE", note: "Left to a person: the tender could not be read" } : x.cut ? { verdict: "LEAVE", note: "Left to a person: the tender's text is too long to be read whole" } : verdictOf(facts);
    let applied = false;
    if (!o.dryRun)
      applied = await db.$transaction(async (tx) => {
        const set = v.verdict !== "LEAVE" && (await tx.tenderMerged.updateMany({ where: { id: x.t.id, app: "NOT_DECIDED" }, data: { app: v.verdict } })).count === 1;
        if (set) await tx.activityLog.create({ data: { userId: null, userName: AUTO_APP_ACTOR, userEmail: null, action: "UPDATE", tableName: "TenderMerged", recordId: String(x.t.id), referenceNo: x.t.referenceNo, details: `Updated app to "${v.verdict}" on tender #${x.t.id} (automatic). ${v.note}` } });
        const data = { verdict: v.verdict, note: v.note, facts: facts ?? {}, seen: x.seen, model: AUTO_APP_MODEL, applied: set, at: new Date() };
        await tx.tenderAutoApp.upsert({ where: { tenderId: x.t.id }, create: { tenderId: x.t.id, ...data }, update: data });
        return set;
      });
    res.read++;
    res.waiting--;
    res[v.verdict === "YES" ? "yes" : v.verdict === "NO" ? "no" : "left"]++;
    res.rows.push({ id: x.t.id, referenceNo: x.t.referenceNo, verdict: v.verdict, note: v.note, applied, facts });
  }
  return res;
}
