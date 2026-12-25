import { connection } from "next/server";
import { notFound } from "next/navigation";
import { FlowPage, InnerTabs } from "@/components/flow/page";
import { tenderDeskStage, TENDER_DESK } from "@/lib/tender-desk/pages";
import { requireFlowUser } from "../../flow/_auth";
import { FlowFrame } from "../../flow/_frame";
import { STAGE_TABS, type Search } from "../_tabs";
import { AllocatedBadges } from "../_tenders/allocated";
import { UploadButton } from "../_tenders/upload";
import { canWrite } from "@/lib/access/pages";

export const metadata = { title: "Tender desk" };
export const instant = false;

/** One stage of the tender desk (lib/tender-desk/pages.ts): its sections as inner tabs, one shared table each. */
export default async function TenderDeskStagePage({ params, searchParams }: { params: Promise<{ stage: string }>; searchParams: Search }) {
  await connection();
  const { stage: slug } = await params;
  const stage = tenderDeskStage(slug);
  if (!stage) notFound();
  const user = await requireFlowUser(`${TENDER_DESK}/${slug}`);
  const sp = await searchParams;
  const tab = stage.tabs.find((t) => t.id === sp.tab) ?? stage.tabs[0];
  const render = STAGE_TABS[stage.slug]?.[tab.id];
  return (
    <FlowFrame>
      <FlowPage title={stage.label} subtitle={stage.summary} actions={slug === "find" && tab.id === "tenders" && canWrite(user, TENDER_DESK) && <UploadButton />}>
        <AllocatedBadges stage={stage.slug} tab={tab.id} who={sp.who} />
        {stage.tabs.length > 1 && <InnerTabs label={stage.label} tabs={stage.tabs} current={tab.id} href={(t) => `?tab=${t.id}${sp.who ? `&who=${encodeURIComponent(sp.who)}` : ""}`} />}
        {render ? await render(sp) : notFound()}
      </FlowPage>
    </FlowFrame>
  );
}
