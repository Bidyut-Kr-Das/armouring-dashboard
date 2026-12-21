import { connection } from "next/server";
import { auth } from "@/auth";
import { can } from "@/lib/access/roles";
import { InnerTabs } from "@/components/flow/page";
import { tableProps } from "@/components/table/server-table";
import { dbFor } from "@/lib/db";
import { dpSettings } from "@/lib/drum-purchase/data";
import { PLANT_NAME, type DpPlant } from "@/lib/drum-purchase/settings";
import { plantOf } from "@/lib/plant-request";
import { DrumShell } from "../_shell";
import { RequisitionTable } from "../_parts";

// Drum purchase, screen 2 (guide 6.2): requisitions (numbers continue from the sheet), with approval. System indents
// (Puja 12-Dec-26: auto-created, never by hand) need one click; an imported row above the plan needs a reason. Sanjay and Sambhu approve for now (Puja 12-Dec-26).
export const metadata = { title: "Drum purchase – Requisitions" };
export const instant = false;

const TABS = [
  { id: "approval", label: "System indents awaiting approval" },
  { id: "list", label: "Requisitions" },
];

// One table per page (house rule): the approvals and the full list are two inner tabs (?tab=), not two stacked tables.
export default async function DrumRequisitionsPage({ params, searchParams }: { params: Promise<{ plant: string }>; searchParams: Promise<{ tab?: string }> }) {
  await connection();
  const plant = await plantOf(params);
  const want = (await searchParams).tab;
  const tab = TABS.find((t) => t.id === want) ?? TABS[0];
  const dp: DpPlant = plant === "dhulagori" ? "dhulagori" : "kgp";
  const [session, settings, notes] = await Promise.all([auth(), dpSettings(), dbFor("kgp").dpRequisition.count({ where: { plant: dp, importNote: { not: null } } })]);
  const user = session?.user;
  const approver = !!user && (can(user, "approve") || settings.approvers.map((a) => a.toLowerCase()).includes((user.email ?? "").toLowerCase()));
  return (
    <DrumShell
      plant={plant}
      title={`Requisitions · ${PLANT_NAME[dp]}`}
      subtitle={`Indents are raised by the system from the plan (never by hand) and sent to Sanjay or Sambhu for approval. The earlier ones were imported once from the Drum Requirement sheet (read only). Balance = quantity − delivered. "Against plan": open requisitions, oldest first, are plan-backed while they stay within what the plan still needs to buy; the rest is extra. ${settings.autoApprovePlanBacked ? "Plan-backed requisitions approve themselves." : "Approval is by hand for now; plan-backed approval by itself comes later."}`}
      updated={notes ? `${notes} imported rows carry a note to check (Import note column)` : undefined}
    >
      <InnerTabs label="Requisitions" tabs={TABS} current={tab.id} href={(t) => `?tab=${t.id}`} />
      {tab.id === "approval" ? (
        <RequisitionTable table={await tableProps({ name: "dp-approvals", machineCode: dp.toUpperCase() })} approver={approver} />
      ) : (
        <RequisitionTable table={await tableProps({ name: "dp-requisitions", machineCode: dp.toUpperCase(), initialFilters: { status: ["PENDING", "(blank)"] } })} approver={approver} />
      )}
    </DrumShell>
  );
}
