import { connection } from "next/server";
import { FlowPage, InnerTabs, LinkSwitch } from "@/components/flow/page";
import { CopyText } from "@/components/khg/copy-text";
import { buttonClass } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/field";
import { Panel } from "@/components/ui/panel";
import { can, NO_PERMISSION } from "@/lib/access/roles";
import { db } from "@/lib/db";
import { followedClients, lastSearch } from "@/lib/marketing/awards";
import { CHANNELS, isSegment, searchPrompt, SEGMENTS, SIGNALS } from "@/lib/marketing/awards-seed";
import { marketingPage } from "@/lib/marketing/pages";
import { istToday } from "@/lib/marketing/rules";
import { TABLES, type TableName } from "@/lib/tables/defs";
import { prismaDb } from "@/lib/tender/sql";
import { requireFlowUser } from "../../flow/_auth";
import { FlowFrame } from "../../flow/_frame";
import { addAwardsAction } from "../actions";
import { MarketingTable, Notice, one, type Search } from "../_parts";

export const metadata = { title: "Market intelligence" };
export const instant = false;

const SEARCH = "search";
const NOTE = "An enquiry counts for an award when its party name has the contractor's words and its utility or mail subject the utility's, from 180 days before the award on. A row opens the award.";

/** Award watch (user, 17-Dec-26): awards against our enquiries, the reviews, and the search prompts with the paste-back box. */
export default async function AwardsPage({ searchParams }: { searchParams: Search }) {
  await connection();
  const user = await requireFlowUser("/marketing/awards");
  const sp = await searchParams, page = marketingPage("awards")!, sql = prismaDb(db), today = istToday();
  const tabs = [...page.panels.map((p) => ({ id: p.table, label: TABLES[p.table as TableName].title })), { id: SEARCH, label: "Search and add" }];
  const tab = tabs.find((t) => t.id === one(sp.tab))?.id ?? tabs[0].id;
  const panel = page.panels.find((p) => p.table === tab);
  const picked = one(sp.segment), segment = isSegment(picked) ? picked : SEGMENTS[0];
  const last = await lastSearch(sql).catch(() => null);
  const prompt = tab === SEARCH ? searchPrompt(segment, today, 30, segment.endsWith("EPC") ? await followedClients(sql, today).catch(() => []) : []) : "";
  return (
    <FlowFrame>
      <FlowPage title={page.label} subtitle={page.summary}>
        <Notice error={one(sp.error)} ok={one(sp.ok)} />
        <InnerTabs label="Market intelligence" tabs={tabs} current={tab} href={(t) => `?tab=${t.id}`} />
        {panel ? (
          <MarketingTable key={panel.table} panel={panel.table === "mkt-awards" ? { ...panel, note: last ? `${NOTE} ${last.text}` : NOTE } : { ...panel, note: "Confirmed awards only. Cover = share of awards whose enquiry reached us." }} />
        ) : (
          <>
            <LinkSwitch label="Segment" options={SEGMENTS.map((s) => ({ value: s, label: s, href: `?tab=${SEARCH}&segment=${encodeURIComponent(s)}` }))} current={segment} />
            <Panel title="1. Prompt for any AI" subtitle={`The same prompt for Perplexity, ChatGPT, Gemini, Manus, Qwen or Claude. Where it looks: ${SIGNALS[segment].where}.`} aside={<CopyText text={prompt} />}>
              <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-control border border-line bg-surface p-3 text-label text-ink-2">{prompt}</pre>
            </Panel>
            <Panel title="2. Paste its answer" subtitle="New awards are added as To check; one already on the list only gets the name of this AI beside it. Entries without a company, date or source link are left out.">
              {can(user, "edit.tender") ? (
                <form action={addAwardsAction} className="space-y-3">
                  <input type="hidden" name="segment" value={segment} />
                  <Field label="Answer from"><Select name="channel" className="sm:w-56">{CHANNELS.map((c) => <option key={c}>{c}</option>)}</Select></Field>
                  <Field label="Answer"><textarea name="reply" required className="min-h-40 w-full rounded-control border border-line bg-surface px-3 py-2 text-body text-ink hover:border-ink-3" /></Field>
                  <button type="submit" className={buttonClass("primary")}>Add to the list</button>
                </form>
              ) : <p className="text-label text-ink-2">{NO_PERMISSION("edit.tender")}</p>}
            </Panel>
          </>
        )}
      </FlowPage>
    </FlowFrame>
  );
}
