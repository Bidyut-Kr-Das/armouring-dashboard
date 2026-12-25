import { Accordion } from "@/components/ui/accordion";
import { ChartNoAxesColumn } from "lucide-react";
import { connection } from "next/server";
import { InnerTabs } from "@/components/flow/page";
import { ServerTable } from "@/components/table/server-table";
import { Badge } from "@/components/ui/badge";
import { Panel } from "@/components/ui/panel";
import { Stat, Stats } from "@/components/ui/stat";
import { db } from "@/lib/db";
import { distTotals, retentionReceivable, unallocated } from "@/lib/dist/data";
import { balanceToBill, sharePct, TO_CONFIRM } from "@/lib/dist/formulas";
import { int } from "@/lib/format";
import { DistFrame, distFresh, DistNotConnected, money, requireDistUser } from "./_shell";

export const metadata = { title: "Distribution projects" };
export const instant = false;

const SOURCES = ["dist_project", "dist_bill", "dist_retention", "dist_receipt", "dist_allocation"];

/**
 * Distribution Projects overview (guide section 2, /dist; Power BI pages 1 and 17): the headline tiles, then outstanding
 * by state, by category and by project. Actual OS and Net investment are "to confirm" (guide section 4): the review's
 * own figures do not follow the proposed formulas (tests/dist/formulas.test.ts), so no figure is put in their place.
 */
export default async function DistOverviewPage({ searchParams }: PageProps<"/dist">) {
  await connection();
  await requireDistUser("/dist");
  const fresh = await distFresh(SOURCES);
  const ok = fresh.has(SOURCES);
  const t = ok ? await distTotals(db) : null;
  const yetPct = t ? sharePct(t.yetToDoOs, t.billWiseOs) : null;
  // One table per tab: two tables each sized to the window pushed each other and the page jumped (user, 17-Dec-26).
  const tabs = [{ id: "by-state", label: "Outstanding by state" }, { id: "by-category", label: "Outstanding by category" }, { id: "projects", label: "Projects" }];
  const sp = await searchParams;
  const tab = tabs.find((x) => x.id === sp.tab)?.id ?? "by-state";
  return (
    <DistFrame
      gaps={[
        "Who sees which projects and states is to confirm (open point 7): until then everyone who may view Distribution Projects sees every project. Follow-up is written only by a bill's owner, its project's HOD or the MD.",
        "A total that fails the data check (DP-E-01: below zero, or a share above 100%) reads “Data check” and is not shown; it is not yet written to a log.",
      ]}
      title="Distribution projects"
      subtitle="EPC power distribution projects: billing, payment follow-up, retention, contractor payments and site progress, from the ERP / Power BI extract. ERP is the master: the website adds only the follow-up, the owners, the log and the flags. All projects are shown; choose filters in the tables."
      updated={fresh.updated}
    >
      {t ? (
        <>
          <Stats>
            <Stat label="Bill-wise OS" value={money(t.billWiseOs)} note={`${int(t.openBills)} open bills`} />
            <Stat label="Retention receivable" value={money(retentionReceivable(t))} note={`Interim ${money(t.retInterim)} · Final ${money(t.retFinal)} · Erection-final ${money(t.retErection)}`} />
            <Stat label="Received, last 30 days" value={money(t.received30)} note={`Today ${money(t.receivedToday)} · this month ${money(t.receivedMonth)}`} />
            <Stat label="Open red flags" value={int(t.openFlags)} tone={t.openFlags ? "critical" : undefined} />
            <Stat label="Follow-up yet to do" value={int(t.yetToDo)} tone={t.yetToDo ? "critical" : undefined} note={`${money(t.yetToDoOs)}${yetPct === null ? "" : ` · ${Math.round(yetPct)}% of bill-wise OS`}`} />
            <Stat label="Open bills with no owner" value={int(t.noOwner)} tone={t.noOwner ? "critical" : undefined} note="DP-A-01: every open bill has an owner" />
          </Stats>
          <Accordion icon={<ChartNoAxesColumn className="size-4" aria-hidden />} title="6 more figures" hint="Unallocated, balance to bill, deductions, contractors">
            <Stats>
              <Stat label="Actual OS" value={TO_CONFIRM} note="Formula to confirm: bill-wise OS + retention − unallocated, with or without the advance with client" />
              <Stat label="Net investment" value={TO_CONFIRM} note="Formula to confirm (MD)" />
              <Stat label="Balance to bill" value={money(balanceToBill(t.loa, t.billed))} note={`LOA ${money(t.loa)} − billed ${money(t.billed)}`} />
              <Stat label="Unallocated balance" value={money(unallocated(t))} note="Received, not yet matched to bills" />
              <Stat label="Deduction JVs" value={money(t.jvP + t.jvNp)} note={`P JV ${money(t.jvP)} · NP JV ${money(t.jvNp)}`} />
              <Stat label="Paid to contractors" value={money(t.paidContractors)} note="Life to date" />
            </Stats>
          </Accordion>
        </>
      ) : (
        <DistNotConnected tables={fresh.missing(SOURCES)} />
      )}
      {ok && (
        <>
          <InnerTabs label="Tables" tabs={tabs} current={tab} href={(x) => `?tab=${x.id}`} />
          {tab === "by-state" && (
            <Panel id="by-state" title="Outstanding by state">
              <ServerTable name="dist-os-by" machineCode="DIST" plant="kgp" scopeKey="state" />
            </Panel>
          )}
          {tab === "by-category" && (
            <Panel id="by-category" title="Outstanding by category">
              <ServerTable name="dist-os-by" machineCode="DIST" plant="kgp" scopeKey="category" />
            </Panel>
          )}
          {tab === "projects" && (
            <Panel id="projects" title="Projects" subtitle="Biggest bill-wise outstanding first" aside={<Badge tone="warning">Advance with client: not in the extract yet</Badge>}>
              <ServerTable name="dist-projects" machineCode="DIST" plant="kgp" />
            </Panel>
          )}
        </>
      )}
    </DistFrame>
  );
}
