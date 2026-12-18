import { notFound } from "next/navigation";
import { connection } from "next/server";
import { InnerTabs } from "@/components/flow/page";
import { ServerTable } from "@/components/table/server-table";
import { NotConnected } from "@/components/ui/not-connected";
import { Panel } from "@/components/ui/panel";
import { db } from "@/lib/db";
import type { TableName } from "@/lib/tables/defs";
import { DistFrame, distFresh, Gaps, requireDistUser } from "../../_shell";

export const metadata = { title: "Project – Distribution projects" };
export const instant = false;

/** The flow of 02 Business Workflow, in order: each step is the module's own table, opened on this project (the filter shows and can be cleared). */
const STEPS: { title: string; subtitle: string; table: TableName; scopeKey?: string }[] = [
  { title: "2. Survey and JMR", subtitle: "Locations surveyed, measured and physically closed", table: "dist-progress" },
  { title: "3. Material", subtitle: "BOQ → ordered → issued → consumed", table: "dist-material" },
  { title: "4. Contractors", subtitle: "Bills received, paid, and the check before paying", table: "dist-contractors" },
  { title: "5–6. Open bills and their follow-up", subtitle: "Owner, stage, days open, next date", table: "dist-bills" },
  { title: "7. Money received", subtitle: "Receipts and what is not yet matched to bills", table: "dist-receipts" },
  { title: "8. Retention", subtitle: "Kept back by the client: claimed, released", table: "dist-retention" },
  { title: "Red flags", subtitle: "Open flags on this project", table: "dist-flags", scopeKey: "open" },
];

/**
 * One project traced from LOA to payment on one screen (guide section 8, phase P4 "done when").
 * shortcut: no link to production orders, dispatch or cost centres – the extract has no key joining a project to them; build it when the key is named (open point 1).
 * shortcut: the in-app assistant ("Ask") does not answer about Distribution Projects – its questions and tools are the plant's (lib/assistant); add them once the data is live and the tally is confirmed.
 * shortcut: the steps are filtered by the project's name, so two projects with one name would show together; give the tables a project scope if that happens.
 */
export default async function DistProjectPage({ params, searchParams }: PageProps<"/dist/project/[id]">) {
  await connection();
  const raw = (await params).id;
  let id = raw;
  try {
    id = decodeURIComponent(raw);
  } catch {}
  await requireDistUser(`/dist/project/${encodeURIComponent(id)}`);
  const project = await db.distProject.findUnique({ where: { id }, select: { id: true, name: true, state: true, client: true } }).catch(() => null);
  if (!project) notFound();
  const fresh = await distFresh(["dist_project", "dist_bill"]);
  // One table per tab: two tables each sized to the window pushed each other and the page jumped (user, 17-Dec-26).
  const tabs = [{ id: "loa", label: "1. Order won (LOA)" }, ...STEPS.map((s) => ({ id: s.table, label: s.title }))];
  const sp = await searchParams;
  const tab = tabs.find((t) => t.id === sp.tab)?.id ?? "loa";
  const step = STEPS.find((s) => s.table === tab);
  return (
    <DistFrame
      title={project.name}
      subtitle={`${[project.state, project.client].filter(Boolean).join(" · ") || "Project"} – from the order won (LOA) to the money received, step by step. Each table is opened on this project; the filter is shown in the table and can be cleared.`}
      updated={fresh.updated}
      back={{ href: "/dist", label: "Distribution projects" }}
    >
      <InnerTabs label="Tables" tabs={tabs} current={tab} href={(t) => `?tab=${t.id}`} />
      {step ? (
        <Panel key={step.table} id={step.table} title={step.title} subtitle={step.subtitle}>
          <ServerTable name={step.table} machineCode="DIST" plant="kgp" scopeKey={step.scopeKey} initialFilters={{ project: [project.name] }} />
        </Panel>
      ) : (
        <Panel id="loa" title="1. Order won (LOA)" subtitle="LOA value, billed so far, balance to bill, outstanding and retention">
          <ServerTable name="dist-projects" machineCode="DIST" plant="kgp" initialFilters={{ id: [project.id] }} />
        </Panel>
      )}
      <NotConnected message="Not connected: production orders, dispatch and cost centres of this project">
        The link from an EPC project to the cable / conductor production orders made for it, their dispatch, and its cost centres (purchase, logistics, raw material, consumables) needs a key that joins the two – the
        project&apos;s code on the production order or the cost centre. The extract does not carry one yet, so nothing is shown here and nothing is guessed.
      </NotConnected>
      <NotConnected message="Not connected: the assistant (Ask) for Distribution Projects">
        The in-app assistant answers about the plant&apos;s plan, cards and rules only. It does not yet answer about projects, bills, flags or the DP rules; that is added once the extract is live and the headline figures are confirmed.
      </NotConnected>
      <Gaps items={["The steps are opened on the project's name: two projects with the same name would show together."]} />
    </DistFrame>
  );
}
