import { Accordion } from "@/components/ui/accordion";
import { connection } from "next/server";
import { InnerTabs } from "@/components/flow/page";
import { ServerTable } from "@/components/table/server-table";
import { Badge } from "@/components/ui/badge";
import { Panel } from "@/components/ui/panel";
import { Stat, Stats } from "@/components/ui/stat";
import { can, rolesWith } from "@/lib/access/roles";
import { plantToday } from "@/lib/club/load";
import { db } from "@/lib/db";
import { stageCounts } from "@/lib/dist/data";
import { STAGES } from "@/lib/dist/followup";
import { distPage } from "@/lib/dist/pages";
import { dueBills, reminderOn, reminders, REMINDER_SETTING } from "@/lib/dist/reminder";
import { int } from "@/lib/format";
import { AssignProject, HodEntry, ReminderSwitch } from "../_forms";
import { DistFrame, distFresh, DistNotConnected, money, requireDistUser } from "../_shell";

export const metadata = { title: "Bill follow-up – Distribution projects" };
export const instant = false;

const SOURCES = ["dist_project", "dist_bill"];

/**
 * Bill-wise follow-up board (guide section 2 /dist/followup, phase P1; Power BI page 1): open bills per stage, the
 * signed-in owner's own bills, then every open bill. No bill without an owner: directors and the MD give a project's
 * unowned bills to an owner here, or one bill at a time on the bill's page.
 * shortcut: the stage strip and the table's stage filter stand in for a drag-and-drop Kanban; build that if the MD wants cards.
 */
export default async function DistFollowupPage({ searchParams }: PageProps<"/dist/followup">) {
  await connection();
  const user = await requireDistUser("/dist/followup");
  const page = distPage("followup")!;
  const fresh = await distFresh(SOURCES);
  if (!fresh.has(SOURCES))
    return (
      <DistFrame title={page.label} subtitle={page.summary} updated={fresh.updated}>
        <DistNotConnected tables={fresh.missing(SOURCES)} />
      </DistFrame>
    );
  const assign = can(user, "edit.distOwner");
  const today = plantToday();
  const [stages, owners, unowned, projects, setting, due] = await Promise.all([
    stageCounts(db),
    assign ? db.user.findMany({ where: { role: { in: rolesWith("edit.distFollowup") } }, select: { id: true, name: true, email: true }, orderBy: { email: "asc" } }) : [],
    assign ? db.distProject.findMany({ where: { bills: { some: { balance: { gt: 0 }, ownerUserId: null } } }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [],
    assign ? db.distProject.findMany({ select: { id: true, name: true, hodUserId: true }, orderBy: { name: "asc" } }) : [],
    db.setting.findUnique({ where: { key: REMINDER_SETTING } }),
    dueBills(db, today),
  ]);
  const on = reminderOn(setting?.value);
  const mails = reminders(due, today);
  // One table per tab: two tables each sized to the window pushed each other and the page jumped (user, 17-Dec-26).
  const tabs = [...(can(user, "edit.distFollowup") ? [{ id: "mine", label: "Your bills" }] : []), { id: "bills", label: "Open bills" }, { id: "reminder", label: "Daily reminder" }];
  const sp = await searchParams;
  const tab = tabs.find((t) => t.id === sp.tab)?.id ?? tabs[0].id;
  return (
    <DistFrame
      gaps={["Kanban cards by stage: the stage strip above and the table's Follow-up stage filter stand in for them."]}
      title={page.label}
      subtitle={
        <>
          {page.summary} A stage moves one step at a time, and only with a follow-up entry (DP-A-06, DP-A-07); the stage list is as in the Power BI today (to confirm). All projects are shown; choose filters in the
          table. From Power BI “Project Payment Followup”: {page.powerBi}.
        </>
      }
      updated={fresh.updated}
    >
      <Stats>
        {STAGES.map((s) => {
          const c = stages.find((x) => x.stage === s);
          return <Stat key={s} label={s} value={int(c?.bills ?? 0)} note={c ? money(c.os) : undefined} tone={s === STAGES[0] && c ? "critical" : undefined} />;
        })}
      </Stats>
      <InnerTabs label="Tables" tabs={tabs} current={tab} href={(t) => `?tab=${t.id}`} />
      {tab === "mine" && (
        <Panel id="mine" title="Your bills" subtitle="Open bills you are the follow-up owner of">
          <ServerTable name="dist-bills" machineCode="DIST" plant="kgp" scopeKey={user.id} />
        </Panel>
      )}
      {tab === "bills" && assign && (
        <Accordion id="assign" title="Assign owners" hint="Gives every open bill of the project that has no owner to one owner. Owners are users with the Projects role (Admin → Users). One bill at a time: on the bill's page" badge={unowned.length ? <Badge tone="critical">{unowned.length} projects with no owner</Badge> : undefined}>
          {unowned.length ? (
            <AssignProject projects={unowned.map((p) => ({ id: p.id, label: p.name }))} owners={owners.map((o) => ({ id: o.id, label: o.name ?? o.email }))} />
          ) : (
            <p className="text-label text-ink-2">Every open bill has an owner.</p>
          )}
        </Accordion>
      )}
      {tab === "bills" && assign && (
        <Accordion id="hod" title="Project HOD" hint="The HOD of a project may follow up all its bills and gets its flags. HODs are users with the Projects role (Admin → Users). Every change is logged">
          <HodEntry projects={projects.map((x) => ({ id: x.id, label: x.name, hodUserId: x.hodUserId }))} owners={owners.map((o) => ({ id: o.id, label: o.name ?? o.email }))} />
        </Accordion>
      )}
      {tab === "bills" && (
        <Panel id="bills" title="Open bills" subtitle="Every bill with a balance, oldest first. Open a bill to log a contact and move its stage">
          <ServerTable name="dist-bills" machineCode="DIST" plant="kgp" />
        </Panel>
      )}
      {tab === "reminder" && (
        <Panel
          id="reminder"
          title="Daily reminder"
          subtitle="Each morning an owner gets one mail listing his bills due today: next date today or past, or follow-up not started. It goes only while switched on here, through the scheduled job, and every mail is logged. WhatsApp reminders and escalation are to confirm."
          aside={<Badge tone={on ? "good" : "neutral"}>{on ? "Switched on" : "Switched off"}</Badge>}
        >
          <p className="mb-3 text-label text-ink-2">
            Due today: {int(due.length)} {due.length === 1 ? "bill" : "bills"} with {int(mails.length)} {mails.length === 1 ? "owner" : "owners"}. Bills without an owner get no reminder.
          </p>
          {can(user, "edit.settings") && <ReminderSwitch on={on} />}
          <div className="mt-4">
            <ServerTable name="dist-changes" machineCode="DIST" plant="kgp" scopeKey="reminder,setting" />
          </div>
        </Panel>
      )}
    </DistFrame>
  );
}
