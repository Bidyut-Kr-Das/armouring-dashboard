import { connection } from "next/server";
import { InnerTabs } from "@/components/flow/page";
import { ServerTable } from "@/components/table/server-table";
import { NotConnected } from "@/components/ui/not-connected";
import { Panel } from "@/components/ui/panel";
import { can } from "@/lib/access/roles";
import { db } from "@/lib/db";
import { rulesInForce } from "@/lib/dist/rules";
import { RuleEntry } from "../_forms";
import { DistFrame, requireDistUser } from "../_shell";

export const metadata = { title: "Rules – Distribution projects" };
export const instant = false;

/**
 * The DP rules (guide sections 1.5, 2 /dist/rules and 5; phase P2): the MD edits, others read. The first set is the
 * guide's, all proposed: a rule raises flags only once the MD approves it and, where it has a threshold, gives the days.
 */
export default async function DistRulesPage({ searchParams }: PageProps<"/dist/rules">) {
  await connection();
  const user = await requireDistUser("/dist/rules");
  // The site can be deployed before the migrations are applied (they are run by hand): then the page says so.
  const rules = await rulesInForce(db).catch(() => []);
  // One table per tab: two tables each sized to the window pushed each other and the page jumped (user, 17-Dec-26).
  const tabs = [{ id: "rules", label: "Rules in force" }, { id: "replaced", label: "Earlier versions" }, { id: "log", label: "Changes" }];
  const sp = await searchParams;
  const tab = tabs.find((t) => t.id === sp.tab)?.id ?? "rules";
  return (
    <DistFrame
      title="Rules"
      subtitle="The Distribution Projects rules (DP codes), as the MD gave them on 14-Dec-26. A rule raises red flags only while it is approved; a rule with a threshold in days waits until the MD gives the days (“to confirm” is never replaced by a guess). A rule is never edited in place: each change is a new version and the old one is kept."
    >
      {rules.length ? (
        <>
          <InnerTabs label="Tables" tabs={tabs} current={tab} href={(t) => `?tab=${t.id}`} />
          {tab === "rules" && (
            <Panel id="rules" title="Rules in force">
              <ServerTable name="dist-rules" machineCode="DIST" plant="kgp" />
            </Panel>
          )}
          {tab === "rules" && can(user, "approve") && (
            <Panel id="change" title="Change a rule" subtitle="The MD: approve a rule or switch it off, give its days, or change its wording. DP-A-06, DP-A-07 and DP-E-01 are checks made on entry and on screen: they apply whatever their status">
              <RuleEntry rules={rules.map((r) => ({ code: r.code, rule: r.rule, onFail: r.onFail, status: r.status, days: "days" in r.condition ? (r.condition.days == null ? "" : String(r.condition.days)) : null }))} />
            </Panel>
          )}
          {tab === "replaced" && (
            <Panel id="replaced" title="Earlier versions">
              <ServerTable name="dist-rules" machineCode="DIST" plant="kgp" scopeKey="replaced" />
            </Panel>
          )}
          {tab === "log" && (
            <Panel id="log" title="Changes" subtitle="Who, when, old and new value">
              <ServerTable name="dist-changes" machineCode="DIST" plant="kgp" scopeKey="dist_rule" />
            </Panel>
          )}
        </>
      ) : (
        <NotConnected message="The rules are not loaded yet">The rules table is filled by the database migration 20261214190000_dist_rules_seed, which has not been applied yet. Nothing is flagged until then.</NotConnected>
      )}
    </DistFrame>
  );
}
