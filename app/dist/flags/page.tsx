import { connection } from "next/server";
import { InnerTabs } from "@/components/flow/page";
import { ServerTable } from "@/components/table/server-table";
import { Panel } from "@/components/ui/panel";
import { can } from "@/lib/access/roles";
import type { FlagAct } from "@/lib/dist/rules";
import { CheckNow, FlagEntry } from "../_forms";
import { DistFrame, distFresh, DistNotConnected, Gaps, requireDistUser } from "../_shell";

export const metadata = { title: "Red flags – Distribution projects" };
export const instant = false;

const SOURCES = ["dist_project", "dist_bill"];

/**
 * Red flags (guide section 2 /dist/flags, phase P2): what fails an approved DP rule now, with its owner and age. Flags
 * are raised and closed by the rule check only (after a data load, or "Check now"); the MD may waive one, audit may
 * write a remark. Nothing is sent from here: the escalation chain and its hours are to confirm.
 */
export default async function DistFlagsPage({ searchParams }: PageProps<"/dist/flags">) {
  await connection();
  const user = await requireDistUser("/dist/flags");
  const fresh = await distFresh(SOURCES);
  if (!fresh.has(SOURCES))
    return (
      <DistFrame title="Red flags" updated={fresh.updated}>
        <DistNotConnected tables={fresh.missing(SOURCES)} />
      </DistFrame>
    );
  const md = can(user, "approve");
  const acts: FlagAct[] = [...(can(user, "edit.distAudit") ? (["remark"] as const) : []), ...(md ? (["waive", "reopen"] as const) : [])];
  // One table per tab: two tables each sized to the window pushed each other and the page jumped (user, 17-Dec-26).
  const tabs = [{ id: "mine", label: "Your flags" }, { id: "open", label: "Open flags" }, { id: "closed", label: "Done and waived" }, { id: "log", label: "Waivers and audit remarks" }];
  const sp = await searchParams;
  const tab = tabs.find((t) => t.id === sp.tab)?.id ?? "mine";
  return (
    <DistFrame
      title="Red flags"
      subtitle="What fails an approved rule (Rules) now: one flag per bill, contractor or project, with its owner and how long it has been open. A flag closes by itself when the thing is put right. All projects are shown; choose filters in the table."
      updated={fresh.updated}
      actions={md ? <CheckNow /> : undefined}
    >
      <InnerTabs label="Tables" tabs={tabs} current={tab} href={(t) => `?tab=${t.id}`} />
      {tab === "mine" && (
        <Panel id="mine" title="Your flags" subtitle="Open flags on your bills and your projects">
          <ServerTable name="dist-flags" machineCode="DIST" plant="kgp" scopeKey={user.id} />
        </Panel>
      )}
      {tab === "open" && (
        <Panel id="open" title="Open flags" subtitle="Oldest first. Filter Owner, Rule or Project">
          <ServerTable name="dist-flags" machineCode="DIST" plant="kgp" scopeKey="open" />
        </Panel>
      )}
      {tab === "open" && acts.length > 0 && (
        <Panel id="act" title="On one flag" subtitle="Give the flag's number (the No column). The MD waives a flag with the reason, or takes a waiver back; audit writes a remark. Each is logged">
          <FlagEntry acts={acts} />
        </Panel>
      )}
      {tab === "closed" && (
        <Panel id="closed" title="Done and waived">
          <ServerTable name="dist-flags" machineCode="DIST" plant="kgp" scopeKey="closed" />
        </Panel>
      )}
      {tab === "log" && (
        <Panel id="log" title="Waivers and audit remarks" subtitle="Who, when, old and new value">
          <ServerTable name="dist-changes" machineCode="DIST" plant="kgp" scopeKey="dist_flag" />
        </Panel>
      )}
      <Gaps
        items={[
          "Escalation (owner → HOD → director → MD) and its hours are to confirm by the MD: a flag shows its owner and its age, and nothing is sent or escalated yet.",
          "Flags go to website users. A project with no HOD set (Bill follow-up → Project HOD) has its HOD flags with no owner.",
          "The owners' morning mail lists bills due, not yet their flags.",
        ]}
      />
    </DistFrame>
  );
}
