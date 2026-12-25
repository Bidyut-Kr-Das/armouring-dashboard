// A batch job that carries on by itself while work is left (Puja, 25-Dec-26): the scheduled workflow does not fire reliably, so a batch
// that leaves work frees its claim and calls its own route once more. The call only has to reach the server; its answer is not awaited.
import type { Db } from "./sql.ts";

const SITE = (process.env.FREIGHT_APP_URL || "https://armouring-dashboard-v1.vercel.app").replace(/\/$/, "");

export async function chainNext(db: Db, job: string, path: string): Promise<void> {
  await db.query(`UPDATE sync_state SET last_success_at = now() - interval '1 hour' WHERE job = $1`, [job]);
  await Promise.race([fetch(`${SITE}${path}`, { cache: "no-store", headers: { authorization: `Bearer ${process.env.JOB_SECRET ?? ""}` } }).catch(() => null), new Promise((res) => setTimeout(res, 3_000))]);
}
