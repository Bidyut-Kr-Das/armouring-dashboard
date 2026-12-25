import { Accordion } from "@/components/ui/accordion";
import { Gavel } from "lucide-react";
import { connection } from "next/server";
import Link from "next/link";
import { FlowPage } from "@/components/flow/page";
import { buttonClass } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { NotConnected } from "@/components/ui/not-connected";
import { Badge } from "@/components/ui/badge";
import { Stat, Stats } from "@/components/ui/stat";
import { can } from "@/lib/access/roles";
import { db } from "@/lib/db";
import { homeFigures, lockedMoney, nextDecision, NOT_READY, ready } from "@/lib/marketing/read";
import { istToday } from "@/lib/marketing/rules";
import { readRules } from "@/lib/marketing/write";
import { int } from "@/lib/format";
import { prismaDb } from "@/lib/tender/sql";
import { requireFlowUser } from "../flow/_auth";
import { FlowFrame } from "../flow/_frame";
import { decideBidAction } from "./actions";
import { MarketingTable, Notice, one, type Search } from "./_parts";

export const metadata = { title: "Marketing" };
export const instant = false;

/**
 * Marketing home (Developer Guide §10, MD mail 14-Dec-26): the six tiles, the approval queue one proposal at a time
 * (R9), then the tenders closing soonest. A director sees the tiles and the queue only (R10: summary view).
 */
export default async function MarketingHome({ searchParams }: { searchParams: Search }) {
  await connection();
  const user = await requireFlowUser("/marketing");
  const sp = await searchParams;
  const d = prismaDb(db);
  if (!(await ready(d, "mkt_tender")))
    return (
      <FlowFrame>
        <FlowPage title="Marketing" subtitle="Tender to contract: what happens before an enquiry.">
          <NotConnected message={NOT_READY("20261214130000_marketing")}>The figures show once the migration is applied. Nothing is shown as 0 until then.</NotConnected>
        </FlowPage>
      </FlowFrame>
    );
  const rules = await readRules(d);
  // The registers come with their own migration (20261214200000_marketing_bg_emd): without it the tile shows no figure.
  const [f, waiting, locked] = await Promise.all([homeFigures(d, istToday(), rules), nextDecision(d), ready(d, "mkt_emd").then((ok) => (ok ? lockedMoney(d) : null))]);
  return (
    <FlowFrame>
      <FlowPage title="Marketing" subtitle="Tender to contract: what happens before an enquiry. Find, read, qualify, decide, price, submit, follow up.">
        <Notice error={one(sp.error)} ok={one(sp.ok)} />
        <Stats>
          <Stat label="Open tenders" value={int(f.open)} />
          <Stat label={`Closing in ${rules.days_left_red} days`} value={int(f.closing)} tone={f.closing ? "critical" : undefined} />
          <Stat label="Bid decisions waiting" value={int(f.decisionsWaiting)} tone={f.decisionsWaiting ? "warning" : undefined} />
          <Stat label="L1, order pending" value={int(f.l1Pending)} />
          <Stat label="Money locked in BG / EMD" value={locked ? int(locked.bg + locked.emd) : "–"} note={locked ? `BG not released ${int(locked.bg)}, EMD not refunded ${int(locked.emd)}` : "BG and EMD registers are not in the database yet"} />
          <Stat label="Certificate drive" value={f.supplies ? `${Math.round((f.suppliesVerified / f.supplies) * 100)}%` : "–"} note={`${int(f.suppliesVerified)} of ${int(f.supplies)} past supplies have a verified certificate`} />
        </Stats>

        <Accordion icon={<Gavel className="size-4" aria-hidden />} title="Bid decisions waiting" hint="One proposal at a time: Approve, Reject or Hold, with a note" badge={waiting ? <Badge tone="warning">{waiting.waiting}</Badge> : undefined} open={!!sp.error}>
          {!waiting ? (
            <p className="text-label text-ink-2">No proposal is waiting.</p>
          ) : (
            <div className="space-y-3">
              <p className="text-body">
                <Link href={`/marketing/tenders/${waiting.tenderId}`} className="font-semibold text-accent-ink hover:underline">{waiting.tenderRef}</Link>
                {" · "}{waiting.client ?? "–"}{" · "}{waiting.work ?? "–"}
              </p>
              <p className="flex flex-wrap items-center gap-2 text-label text-ink-2">
                <Badge tone={waiting.proposal === "Bid" ? "good" : "neutral"}>Proposed: {waiting.proposal}</Badge>
                {waiting.held && <Badge tone="warning">On hold{waiting.note ? `: ${waiting.note}` : ""}</Badge>}
                <span>by {waiting.proposedBy}</span>
                <span>Last date {waiting.lastDate ?? "–"}</span>
                <span>EMD {waiting.emd == null ? "–" : `${waiting.currency} ${int(waiting.emd)}`}</span>
                <span>QR fit: {waiting.fit}</span>
                <span>{waiting.waiting} waiting in all</span>
              </p>
              <p className="text-body">Reason: {waiting.reason}</p>
              {can(user, "approve") ? (
                <form action={decideBidAction} className="flex flex-wrap items-end gap-3">
                  <input type="hidden" name="id" value={waiting.id} />
                  <input type="hidden" name="back" value="/marketing" />
                  <Field label="Note"><Input name="note" className="sm:w-96" /></Field>
                  <button type="submit" name="decision" value="Approved" className={buttonClass("primary")}>Approve</button>
                  <button type="submit" name="decision" value="Rejected" className={buttonClass()}>Reject</button>
                  <button type="submit" name="decision" value="Hold" className={buttonClass()}>Hold</button>
                </form>
              ) : (
                <p className="text-label text-ink-2">The decision is taken by a user with the &quot;Approve&quot; permission.</p>
              )}
            </div>
          )}
        </Accordion>

        {user.role !== "director" && (
          <MarketingTable panel={{ table: "mkt-tenders", rowPath: "/marketing/tenders", note: "Tenders not yet submitted, the nearest last date first." }} filters={{ due: ["Red", "Amber"] }} sort={{ key: "daysLeft", dir: "asc" }} />
        )}
      </FlowPage>
    </FlowFrame>
  );
}
