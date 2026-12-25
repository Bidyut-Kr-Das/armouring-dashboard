import { connection } from "next/server";
import type { FlowList } from "@/components/flow/data-shapes";
import { LanLink, OfficeLink } from "@/components/flow/lan-link";
import { FlowPage, LinkSwitch } from "@/components/flow/page";
import { one, periodOf, periodOptions, periodStart } from "@/components/flow/period";
import { syncHeader } from "@/components/flow/sync-strip";
import { Stat, Stats } from "@/components/ui/stat";
import { flowEnquiries, flowTenders } from "@/lib/flow/data";
import type { EnquiryRow, TenderRow } from "@/lib/flow/types";
import { int } from "@/lib/format";
import { connected, NC, resultOf, tabOf, TENDER_TABS as TABS, tenderInPeriod, tenderTabs, yes, type TenderTab as Tab } from "@/lib/tables/defs-flow";
import { requireFlowUser } from "../_auth";
import { FlowFrame, FlowViewSwitch } from "../_frame";
import { FlowTable } from "../_table";
import { flowProps } from "../_tables";

export const metadata = { title: "Tenders (Business Flow)" };
export const instant = false;

const RESULTS = ["Won", "Lost", "Open"] as const;

/** Stage 0 – Tender: ERP tenders with the Tender Executive Dashboard's fields. Lost tenders stay for the win/loss review. */
export default async function FlowTendersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  await requireFlowUser("/flow/tenders");
  const sp = await searchParams;
  const period = periodOf(one(sp, "period"));
  const start = periodStart(period);
  const tab: Tab = tabOf(one(sp, "tab"));
  const result = one(sp, "result");
  const initialFilters = result && (RESULTS as readonly string[]).includes(result) ? { result } : undefined;

  const [data, enq]: [FlowList<TenderRow>, FlowList<EnquiryRow>] = await Promise.all([flowTenders(), flowEnquiries()]);
  const { inTab } = tenderTabs(enq.rows);

  const tenders = data.rows.filter((t) => tenderInPeriod(t, start));
  const shown = tenders.filter(inTab[tab]);
  const table = await flowProps("flow-tenders", { period, tab }, initialFilters);

  const count = (r: string) => shown.filter((t) => resultOf(t) === r).length;
  const notConnected = tenders.filter((t) => !connected(t)).length;
  const ai = tenders.filter((t) => yes(t.aiRelevance));
  const apm = tenders.filter((t) => yes(t.approvals?.apm));
  const link = (o: { tab?: Tab; result?: string }) => {
    const q = new URLSearchParams();
    if (period !== "12m") q.set("period", period);
    const tb = o.tab ?? tab;
    if (tb !== "all") q.set("tab", tb);
    if (o.result) q.set("result", o.result);
    return q.size ? `/flow/tenders?${q}` : "/flow/tenders";
  };

  const sync = syncHeader(["erpTenders", "tenderDashboard", "enquiries"], [...data.lastSynced, ...enq.lastSynced]);
  // What asks for work; a figure that is 0 has nothing to say here (user, 25-Dec-26). Quotation pending is a badge below.
  const figures: { label: string; n: number; tone?: "warning" }[] = [
    { label: "AI relevance yes, unallocated", n: ai.filter((t) => !t.assignedTo).length, tone: "warning" },
    { label: "APM yes, unallocated", n: apm.filter((t) => !t.assignedTo).length, tone: "warning" },
    { label: "APM yes, allocated", n: apm.filter((t) => t.assignedTo).length },
    { label: "Not connected to tender dashboard", n: notConnected, tone: "warning" },
  ];

  return (
    <FlowFrame>
      <FlowPage
        title="Tender flow"
        subtitle={
          <>
            Every ERP tender of the period: who holds it, whether we take part, and its result. Lost tenders stay for the win/loss review. &quot;{NC}&quot;: the Tender Executive Dashboard has no data for that tender
            yet. Quotation pending: APM yes, taking part, and no quotation no. on its enquiry yet. A docket or contract no. opens its chain.{sync.sources}
          </>
        }
        updated={sync.updated}
        actions={
          <>
            <OfficeLink path="kit" label="Tender kit library" />
            <LanLink app="tenders" />
            <FlowViewSwitch />
          </>
        }
      >
        <Stats>
          {figures.filter((x) => x.n).map((x) => <Stat key={x.label} label={x.label} value={int(x.n)} tone={x.tone} />)}
        </Stats>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
          <LinkSwitch label="Period" options={periodOptions("/flow/tenders", sp)} current={period} />
          <LinkSwitch label="Show" current={tab} options={TABS.map((t) => ({ value: t.value, label: t.label, count: tenders.filter(inTab[t.value]).length, href: link({ tab: t.value }) }))} />
          <LinkSwitch
            label="Result"
            current={initialFilters?.result ?? "all"}
            options={[{ value: "all", label: "All", href: link({}) }, ...RESULTS.map((r) => ({ value: r, label: r, count: count(r), href: link({ result: r }) }))]}
          />
        </div>
          <FlowTable
            props={table}
            chain={{ tenderVrno: "tenderVrno", docketNo: "docketNo", contractNo: "contractNo" }}
            lan={{ app: "tenders", numberKey: "tenderRefNo", docsKey: "tenderVrno", kitKey: "kitKey" }}
          />
      </FlowPage>
    </FlowFrame>
  );
}
