import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Stat, Stats } from "@/components/ui/stat";
import Link from "next/link";
import { connection } from "next/server";
import type { FlowHomeData, FlowList, FlowProfitData } from "@/components/flow/data-shapes";
import { fyOf, inFy } from "@/components/flow/fy";
import { FlowPage, RedCount } from "@/components/flow/page";
import { syncHeader } from "@/components/flow/sync-strip";
import { InfoTip } from "@/components/ui/info-tip";
import { PROFIT_ORDER, PROFIT_TONES } from "@/components/flow/words";
import { Badge } from "@/components/ui/badge";
import { flowHome, flowProfit, flowTenders } from "@/lib/flow/data";
import type { TenderRow } from "@/lib/flow/types";
import { int, km } from "@/lib/format";
import { db } from "@/lib/db";
import { ready, stageCounts } from "@/lib/marketing/read";
import { prismaDb } from "@/lib/tender/sql";
import { rupees } from "@/lib/sales/offer-plan";
import { flowNotConnected } from "@/lib/not-connected";
import type { FlowSource } from "@/lib/flow/types";
import { requireFlowUser } from "./_auth";
import { FlowFrame, FlowViewSwitch } from "./_frame";

export const metadata = { title: "Business Flow" };
export const instant = false;

/** null: the Tenders stage has no flow page in the menus, so its card is a plain figure (user, 25-Dec-26). */
const STAGE_PAGE = [null, "/flow/enquiries", "/flow/quotations", "/flow/contracts"] as const;
/** The source each stage's count comes from: a stage whose source is not connected says so instead of 0. */
const STAGE_SOURCE: readonly FlowSource[] = ["erpTenders", "enquiries", "erpQuotations", "erpContracts"];

/** Flow Home, Phase A: the line of stages 0–3, then the year's profit, win/loss, and what is stuck. */
export default async function FlowHomePage() {
  await connection();
  await requireFlowUser("/flow");
  const fy = fyOf();
  const [home, profit, tenders]: [FlowHomeData, FlowProfitData, FlowList<TenderRow>] = await Promise.all([flowHome(), flowProfit({ fy, by: "contract" }), flowTenders()]);
  const statuses = [...home.lastSynced, ...profit.lastSynced, ...tenders.lastSynced];
  // Shown only once the marketing tables are in the database (their migration is applied by the owner).
  const mkt = prismaDb(db);
  // A failure here only hides the Marketing block: the page itself stays as it was (guide §13.7).
  const marketing = await ready(mkt, "mkt_tender").then((ok) => (ok ? stageCounts(mkt) : null)).catch(() => null);

  const fyTenders = tenders.rows.filter((t) => inFy(t.vrDate ?? t.deadline, fy));
  const won = fyTenders.filter((t) => t.won === true).length;
  const lost = fyTenders.filter((t) => t.won === false).length;
  const decided = won + lost;
  const byStatus = PROFIT_ORDER.map((s) => ({ s, rows: profit.rows.filter((r) => r.status === s) }));
  const sync = syncHeader(["erpTenders", "tenderDashboard", "enquiries", "erpQuotations", "erpContracts", "mailTrail"], statuses, { erpContracts: "SFG (live ERP) – contract lines" });

  const enquiriesOut = flowNotConnected("enquiries", statuses);

  return (
    <FlowFrame>
      <FlowPage
        title="Business Flow"
        subtitle={<>Enquiry to contract (stages 0–3), company level. Each figure opens the list behind it.{sync.sources}</>}
        updated={sync.updated}
        actions={<FlowViewSwitch />}
      >
        {/* MD mail 14-Dec-26, Marketing Developer Guide §9: the Marketing stages are the first block of the business flow. */}
        {marketing && (
          <section aria-label="Marketing, before the enquiry">
            <Link href="/marketing/tenders" className="flex flex-wrap items-center gap-2 rounded-panel border border-line-2 bg-surface px-3 py-2 hover:border-(--brand-blue)">
              <span className="text-md font-semibold">Marketing</span>
              <span className="text-label text-ink-2">tender to bid, before the enquiry:</span>
              {marketing.length === 0 && <span className="text-label text-ink-2">no tender yet</span>}
              {marketing.map((s) => <Badge key={s.stage} tone="neutral">{s.stage} {int(s.n)}</Badge>)}
            </Link>
          </section>
        )}

        {/* The stage line */}
        <section aria-label="Stages 0 to 3">
          <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {home.stages.map((s, i) => {
              const missing = STAGE_SOURCE[s.stage] ? flowNotConnected(STAGE_SOURCE[s.stage], statuses) : null;
              return (
              <li key={s.stage} className="relative">
                <Box href={STAGE_PAGE[s.stage]}>
                  <div className="flex items-center gap-2">
                    <Badge tone="accent">{s.stage}</Badge>
                    <span className="text-md font-semibold">{s.label}</span>
                  </div>
                  {missing ? (
                    <p className="text-label font-medium text-warning">{missing}</p>
                  ) : (
                  <>
                  <div className="num text-title">{int(s.count)}</div>
                  <div className="num flex flex-wrap gap-x-3 text-label text-ink-2">
                    {s.km !== null && <span>{km(s.km, 1)} km</span>}
                    {s.rupees !== null && <span>{rupees(s.rupees)}</span>}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <RedCount n={s.red} />
                    <RedCount n={s.late} word="late" />
                    <Badge tone="neutral">{int(s.ballWithUs)} with us</Badge>
                  </div>
                  {s.redWhy && <p className="text-caption text-ink-2">Red: {s.redWhy}</p>}
                  </>
                  )}
                </Box>
                {i < home.stages.length - 1 && (
                  <span aria-hidden className="absolute -right-3 top-1/2 z-10 hidden -translate-y-1/2 text-ink-3 xl:block">
                    <ChevronRight className="size-4" />
                  </span>
                )}
              </li>
              );
            })}
          </ol>
          {home.stages.length === 0 && <p className="text-label text-ink-2">No stage figures yet: the first sync fills them.</p>}
        </section>

        {/* Goal 1: did the year's business yield enough profit? */}
        <section aria-labelledby="profit-title">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 id="profit-title" className="text-md font-semibold">
              Profit by order, FY {fy}
            </h2>
            <InfoTip label="Profit by order">Contracts billed in the year. Conversion cost (machine, labour, power) is not connected yet.</InfoTip>
            <span className="text-label text-ink-2">
              {profit.threshold === null ? "Threshold not set – MD to give" : profit.thresholdLabel ? `Enough profit = margin at least ${profit.threshold}% · ${profit.thresholdLabel}` : `Enough profit = margin at least ${profit.threshold}%`}
            </span>
          </div>
          <div className="mt-2">
            <Stats>
              {byStatus.map(({ s, rows }) => {
                const tone = PROFIT_TONES[s as keyof typeof PROFIT_TONES];
                return <Stat key={s} label={s} value={int(rows.length)} unit={`${rupees(rows.reduce((a, r) => a + r.revenue, 0))} revenue`} tone={tone === "critical" || tone === "warning" ? tone : undefined} href={`/flow/profit?status=${encodeURIComponent(s)}`} />;
              })}
            </Stats>
          </div>
        </section>

        <Stats>
          <Stat label={`Tenders won / lost, FY ${fy}`} value={`${int(won)} / ${int(lost)}`} note={decided ? `Win rate ${Math.round((won / decided) * 100)}% of decided tenders` : "No results known yet"} />
          <Stat href="/flow/response" label="Late across stages 0–3" value={int(home.stages.reduce((a, s) => a + s.late, 0))} unit={enquiriesOut ? "without enquiries" : undefined} note={enquiriesOut ? `Response time. Enquiry stage not counted: ${enquiriesOut}` : "Response time"} />
          <Stat label="Unlinked items" value={int(home.unlinked)} note={home.unlinked ? "A document is missing the number of the stage before it" : "Every item carries the number before it"} />
          <Stat label="Leaks" value={int(home.leaks)} tone={home.leaks ? "critical" : undefined} note={home.leaks ? "Quantities that do not match between two stages" : "Quantities match between stages"} />
        </Stats>
      </FlowPage>
    </FlowFrame>
  );
}

/** A stage's card: a link when the stage has a page. */
function Box({ href, children }: { href: string | null; children: ReactNode }) {
  const look = "flex h-full flex-col gap-1.5 rounded-panel border border-line-2 bg-surface p-3";
  return href ? <Link href={href} className={`${look} hover:border-(--brand-blue)`}>{children}</Link> : <div className={look}>{children}</div>;
}
