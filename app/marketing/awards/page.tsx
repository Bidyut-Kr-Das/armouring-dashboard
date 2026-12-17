import { winnersStatus } from "@/lib/marketing/tender-winners";
import { connection } from "next/server";
import { FlowPage, InnerTabs } from "@/components/flow/page";
import { db } from "@/lib/db";
import { lastSearch } from "@/lib/marketing/awards";
import { suppliesStatus } from "@/lib/marketing/supplies";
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
  const makers = panel.table.startsWith("mkt-maker") || panel.table === "mkt-competitors";
  const tenders = panel.table === "mkt-tender-winners";
  const last = tenders ? await winnersStatus(prismaDb(db)).catch(() => null) : makers ? { text: await suppliesStatus(prismaDb(db)).catch(() => ""), failed: false } : await lastSearch(prismaDb(db)).catch(() => null);
  const note = tenders ? "Enquiries of type Tender from contractors, last 18 months. The same items and quantities, or the same tender number, are one tender. Winner found: from the award list or the web, open the source to check. Likely winner: it later sent a purchase enquiry for the same utility and item." : makers ? "From the makers' own public websites: supply lists, client pages and performance certificates. The contact is the buyer's as its certificate prints it, without a person's name. New lead: never sent us an enquiry; older supply: it last bought over three years ago." : panel.table === "mkt-awards" ? NOTE : "Every award but those marked Not relevant. Cover = share of awards whose enquiry reached us.";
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
