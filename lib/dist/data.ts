// Distribution Projects: the overview's totals, in one read. Rupees. Same SQL client as lib/dist/store.ts.
import { Prisma } from "../generated/prisma/client.ts";
import type { DistDb } from "./store.ts";

export type Totals = {
  loa: number; billed: number; billWiseOs: number; billedOpen: number; allocatedOpen: number; openBills: number; yetToDo: number; yetToDoOs: number; noOwner: number;
  retInterim: number; retFinal: number; retErection: number; cn: number; dn: number; pvCn: number; pvDn: number;
  received: number; receivedToday: number; receivedMonth: number; received30: number; allocatedReceipts: number; jvP: number; jvNp: number; paidContractors: number; openFlags: number;
};

const TODAY = Prisma.sql`(now() AT TIME ZONE 'Asia/Kolkata')::date`;

/** Every figure is a plain sum of source rows; what is made of them (formulas, "to confirm") is lib/dist/formulas.ts. */
export async function distTotals(db: DistDb): Promise<Totals> {
  const [r] = await db.$queryRaw<Record<string, number | null>[]>(Prisma.sql`
    SELECT (SELECT sum(loa_value) FROM dist_project)::float8 AS loa,
           b.*, r.*, n.*, c.*, j.*,
           (SELECT sum(amount) FROM dist_allocation)::float8 AS "allocatedReceipts",
           (SELECT sum(amount) FROM dist_contractor_payment)::float8 AS "paidContractors",
           (SELECT count(*) FROM dist_flag WHERE status = 'open')::int AS "openFlags"
    FROM (SELECT sum(amount)::float8 AS billed, (sum(balance) FILTER (WHERE balance > 0))::float8 AS "billWiseOs", (sum(amount) FILTER (WHERE balance > 0))::float8 AS "billedOpen",
                 (sum(allocated) FILTER (WHERE balance > 0))::float8 AS "allocatedOpen", (count(*) FILTER (WHERE balance > 0))::int AS "openBills",
                 (count(*) FILTER (WHERE balance > 0 AND followup_stage = 'Followup Yet To Do'))::int AS "yetToDo",
                 (sum(balance) FILTER (WHERE balance > 0 AND followup_stage = 'Followup Yet To Do'))::float8 AS "yetToDoOs",
                 (count(*) FILTER (WHERE balance > 0 AND owner_user_id IS NULL))::int AS "noOwner" FROM dist_bill) b,
         (SELECT (sum(amount) FILTER (WHERE kind = 'Interim'))::float8 AS "retInterim", (sum(amount) FILTER (WHERE kind = 'Final'))::float8 AS "retFinal",
                 (sum(amount) FILTER (WHERE kind = 'Erection-Final'))::float8 AS "retErection" FROM dist_retention WHERE released_on IS NULL) r,
         (SELECT (sum(amount) FILTER (WHERE kind = 'CN'))::float8 AS cn, (sum(amount) FILTER (WHERE kind = 'DN'))::float8 AS dn,
                 (sum(amount) FILTER (WHERE kind = 'PV-CN'))::float8 AS "pvCn", (sum(amount) FILTER (WHERE kind = 'PV-DN'))::float8 AS "pvDn" FROM dist_note) n,
         (SELECT sum(amount)::float8 AS received, (sum(amount) FILTER (WHERE date = ${TODAY}))::float8 AS "receivedToday",
                 (sum(amount) FILTER (WHERE to_char(date, 'YYYY-MM') = to_char(${TODAY}, 'YYYY-MM')))::float8 AS "receivedMonth",
                 (sum(amount) FILTER (WHERE date > ${TODAY} - 30))::float8 AS "received30" FROM dist_receipt) c,
         (SELECT (sum(amount) FILTER (WHERE kind = 'P JV'))::float8 AS "jvP", (sum(amount) FILTER (WHERE kind = 'NP JV'))::float8 AS "jvNp" FROM dist_jv) j`);
  return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Number(v ?? 0)])) as Totals;
}

export const retentionReceivable = (t: Totals) => t.retInterim + t.retFinal + t.retErection;
/** Money received and not yet matched to bills. */
export const unallocated = (t: Totals) => t.received - t.allocatedReceipts;
