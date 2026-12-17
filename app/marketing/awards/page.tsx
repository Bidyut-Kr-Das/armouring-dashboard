import { connection } from "next/server";
import { FlowPage, InnerTabs } from "@/components/flow/page";
import { db } from "@/lib/db";
import { lastSearch } from "@/lib/marketing/awards";
import { marketingPage } from "@/lib/marketing/pages";
import { TABLES, type TableName } from "@/lib/tables/defs";
import { prismaDb } from "@/lib/tender/sql";
import { requireFlowUser } from "../../flow/_auth";
import { FlowFrame } from "../../flow/_frame";
import { MarketingTable, Notice, one, type Search } from "../_parts";

export const metadata = { title: "Market intelligence" };
export const instant = false;

const NOTE = "An enquiry counts for an award when its party name has the contractor's words and its utility or mail subject the utility's, from 180 days before the award on. Possible match: the party enquired after the award, but not for this client. A row opens the award.";

/** Market intelligence (user, 17-Dec-26): awards against our enquiries and the reviews. Output only: the search runs in the
 *  backend (app/api/jobs/market-awards), nothing is searched or pasted here (user, 17-Dec-26). */
export default async function AwardsPage({ searchParams }: { searchParams: Search }) {
  await connection();
  await requireFlowUser("/marketing/awards");
  const sp = await searchParams, page = marketingPage("awards")!;
  const tabs = page.panels.map((p) => ({ id: p.table, label: TABLES[p.table as TableName].title }));
  const panel = page.panels.find((p) => p.table === one(sp.tab)) ?? page.panels[0];
  const last = await lastSearch(prismaDb(db)).catch(() => null);
  const note = panel.table === "mkt-awards" ? NOTE : "Every award but those marked Not relevant. Cover = share of awards whose enquiry reached us.";
  return (
    <FlowFrame>
      <FlowPage title={page.label} subtitle={page.summary}>
        <Notice error={one(sp.error)} ok={one(sp.ok)} />
        <InnerTabs label="Market intelligence" tabs={tabs} current={panel.table} href={(t) => `?tab=${t.id}`} />
        {last && <p className={`text-label ${last.failed ? "text-critical" : "text-ink-2"}`}>{last.text}</p>}
        <MarketingTable key={panel.table} panel={{ ...panel, note }} />
      </FlowPage>
    </FlowFrame>
  );
}
