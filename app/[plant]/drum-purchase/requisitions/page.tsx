import { connection } from "next/server";
import { auth } from "@/auth";
import { canWrite } from "@/lib/access/pages";
import { can, viewOnly } from "@/lib/access/roles";
import { plantToday } from "@/lib/club/load";
import { InnerTabs } from "@/components/flow/page";
import { tableProps } from "@/components/table/server-table";
import { dbFor } from "@/lib/db";
import { dpSettings, raiseItems } from "@/lib/drum-purchase/data";
import { PLANT_NAME, type DpPlant } from "@/lib/drum-purchase/settings";
import { plantOf } from "@/lib/plant-request";
import { DrumShell } from "../_shell";
import { RaiseRequisition, RequisitionTable } from "../_parts";

// Drum purchase, screen 2 (guide 6.2; guide of 23-Dec-26, 3.2): requisitions (numbers continue from the sheet), with
// approval and their stage from order to receipt. The system raises indents from the plan; the factory raises one by hand
// with a reason. A plan-backed one needs one click, one above the plan a reason. Sanjay and Sambhu approve for now (Puja 12-Dec-26).
export const metadata = { title: "Drum purchase – Requisitions" };
export const instant = false;

const TABS = [
  { id: "approval", label: "Awaiting approval" },
  { id: "list", label: "All requisitions" },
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
  const mayRaise = !!user && !viewOnly(user) && canWrite(user, "/drum-purchase");
  return (
    <DrumShell
      plant={plant}
      title={`Requisitions · ${PLANT_NAME[dp]}`}
      subtitle={`Indents are raised by the system from the plan; the factory can raise one by hand with a reason. Both go to Sanjay or Sambhu for approval, then to Purchase, Drum orders to place. Stage: awaiting approval, to order, part ordered, ordered, PO raised, part received, closed. Received = the sheet's delivered figure + the receipts of its orders; balance = quantity − received. "Against plan": open requisitions, oldest first, are plan-backed while they stay within what the plan still needs to buy; the rest is extra. The earlier ones were imported once from the Drum Requirement sheet. ${settings.autoApprovePlanBacked ? "Plan-backed requisitions approve themselves." : "Approval is by hand for now."}`}
      updated={notes ? `${notes} imported rows carry a note to check (Import note column)` : undefined}
      actions={mayRaise ? <RaiseRequisition plant={dp} plantName={PLANT_NAME[dp]} items={await raiseItems(dp)} today={plantToday()} /> : undefined}
    >
      <InnerTabs label="Requisitions" tabs={TABS} current={tab.id} href={(t) => `?tab=${t.id}`} />
      {tab.id === "approval" ? (
        <RequisitionTable table={await tableProps({ name: "dp-approvals", machineCode: dp.toUpperCase() })} approver={approver} />
      ) : (
        <RequisitionTable table={await tableProps({ name: "dp-requisitions", machineCode: dp.toUpperCase() })} approver={approver} />
      )}
    </DrumShell>
  );
}
