import { connection } from "next/server";
import { auth } from "@/auth";
import { FlowPage, InnerTabs } from "@/components/flow/page";
import { tableProps } from "@/components/table/server-table";
import { Panel } from "@/components/ui/panel";
import { canWrite } from "@/lib/access/pages";
import { viewOnly } from "@/lib/access/roles";
import { dbFor } from "@/lib/db";
import { loadOrderLines } from "@/lib/drum-purchase/orders-load";
import { loadPoStates } from "@/lib/drum-purchase/po";
import { loadNotify } from "@/lib/escalation/send";
import { FlowFrame } from "../../../flow/_frame";
import { OrderTable } from "./_orders";
import { EscalationTable } from "./_parts";
import { syncNote } from "./_sync";

// Purchase > Packing material > Drum: the order tracker (guide of 23-Dec-26, 3.4; it replaces the Excel "drums" file).
// One order line per row, in tabs: PO awaited, Open orders, Completed; and "Late and escalated", the ERP's drum
// material PO lines with GRN pending and the PO delivery escalation matrix (MD brief, 22-Dec-26; lib/drum-purchase/po.ts),
// unchanged. Whoever can change the Purchase page enters the PO number, changes the promised date, cancels an order, says
// a late PO was escalated and that it reached that person, and types the remarks.
export const metadata = { title: "Purchase – Drum order tracker" };
export const instant = false;

const TABS = [
  { id: "awaited", label: "PO awaited" },
  { id: "open", label: "Open orders" },
  { id: "late", label: "Late and escalated" },
  { id: "done", label: "Completed" },
];

export default async function PurchaseDrumPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  await connection();
  const [session, orders, sync, asked] = await Promise.all([auth(), loadOrderLines(), syncNote(), searchParams]);
  const user = session?.user;
  const mayChange = !!user && !viewOnly(user) && canWrite(user, "/purchase");
  const n = (st: string) => orders.filter((l) => l.status === st).length;
  // The page opens on what waits for a person: orders with no PO number, else the open orders.
  const tab = TABS.find((t) => t.id === asked.tab)?.id ?? (n("PO awaited") ? "awaited" : "open");
  const tabs = TABS.map((t) => (t.id === "awaited" ? { ...t, label: `PO awaited (${n("PO awaited")})` } : t.id === "open" ? { ...t, label: `Open orders (${n("Open")})` } : t));
  const all = { machineCode: "ALL", plant: "kgp" } as const; // both plants, one list
  // An order from before the move to the app has no vendor yet ("To fill"): its form lists the master's vendors.
  const vendors = mayChange && tab !== "late" && tab !== "done" ? (await dbFor("kgp").dpVendor.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { name: true } })).map((v) => v.name) : [];
  return (
    <FlowFrame>
      <FlowPage
        title="Order tracker · Drum material"
        subtitle="One order line per row. PO awaited: orders with no PO number yet (the PO is raised in ERP, its number is entered here). Open orders: PO entered, balance pending. Received = ERP GRNs + arrivals typed in that no GRN covers yet. ERP check compares the line with the ERP's copy of the PO, which runs days behind. Late and escalated: the ERP's PO lines with GRN pending and their escalation."
        updated={sync}
      >
        <InnerTabs label="Orders" tabs={tabs} current={tab} href={(t) => `?tab=${t.id}`} />
        {tab === "late" ? (
          <LateLines mayChange={mayChange} />
        ) : tab === "awaited" ? (
          <Panel id="awaited" title="PO awaited" subtitle={`${n("PO awaited")} order lines with no PO number: send the PO request, then enter the number`}>
            <OrderTable table={await tableProps({ name: "dp-po-awaited", ...all })} mayChange={mayChange} vendors={vendors} />
          </Panel>
        ) : tab === "open" ? (
          <Panel id="open" title="Open orders" subtitle={`${n("Open")} order lines with material still to come · ${orders.filter((l) => l.status === "Open" && l.daysLate).length} past the promised date`}>
            <OrderTable table={await tableProps({ name: "dp-po-open", ...all })} mayChange={mayChange} vendors={vendors} />
          </Panel>
        ) : (
          <Panel id="done" title="Completed" subtitle={`${n("Received")} received in full · ${n("Cancelled")} cancelled`}>
            <OrderTable table={await tableProps({ name: "dp-po-done", ...all })} mayChange={mayChange} closed />
          </Panel>
        )}
      </FlowPage>
    </FlowFrame>
  );
}

/** The ERP's drum material PO lines with GRN pending and their escalation (MD brief, 22-Dec-26): as before the tabs. */
async function LateLines({ mayChange }: { mayChange: boolean }) {
  const [{ lines, levels }, notify] = await Promise.all([loadPoStates(), loadNotify()]);
  const sending = { off: "off, nothing is sent on an escalation", test: "on test", on: "on" }[notify.mode];
  const count = (st: string) => lines.filter((l) => l.status === st).length;
  // Who and after how many days: Masters > Escalation matrix.
  const rule = levels.length
    ? `A PO line with GRN pending is escalated ${levels.map((l, i) => (i ? `then to ${l.to} once due date + ${l.afterDays} days is over without ${levels[i - 1].to}'s confirmation` : `to ${l.to} once its due date + ${l.afterDays} days is over`)).join(", ")}`
    : "Nobody is set for this escalation yet: add the levels on Masters, Escalation matrix";
  return (
    <Panel
      id="po"
      title="Drum material PO lines"
      subtitle={`${count("To escalate")} to escalate · ${count("Escalated, not confirmed")} escalated, not confirmed · ${count("Confirmed")} confirmed · ${count("Overdue")} overdue, not yet to escalate · ${rule} · Mail and WhatsApp: ${sending} · GRN done is an estimate: the item's ERP GRNs counted against the oldest PO first`}
    >
      <EscalationTable
        table={await tableProps({ name: "dp-po-lines", machineCode: "ALL", plant: "kgp", initialFilters: { status: ["To escalate", "Escalated, not confirmed", "Confirmed", "Overdue"] } })}
        mayChange={mayChange}
      />
    </Panel>
  );
}
