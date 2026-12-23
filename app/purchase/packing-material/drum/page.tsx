import { connection } from "next/server";
import { auth } from "@/auth";
import { FlowPage } from "@/components/flow/page";
import { tableProps } from "@/components/table/server-table";
import { Panel } from "@/components/ui/panel";
import { canWrite } from "@/lib/access/pages";
import { viewOnly } from "@/lib/access/roles";
import { loadPoStates } from "@/lib/drum-purchase/po";
import { loadNotify } from "@/lib/escalation/send";
import { FlowFrame } from "../../../flow/_frame";
import { EscalationTable } from "./_parts";

// Purchase > Packing material > Drum (user, 22-Dec-26): the drum material PO lines with GRN pending and the PO delivery
// escalation matrix (MD brief, 22-Dec-26; lib/drum-purchase/po.ts). Whoever can change the Purchase page says a late PO
// was escalated, then that it reached that person, and types the remark at any stage (user, 22-Dec-26).
export const metadata = { title: "Purchase – Drum GRN pending" };
export const instant = false;

export default async function PurchaseDrumPage() {
  await connection();
  const [session, { lines, levels, asOf }, notify] = await Promise.all([auth(), loadPoStates(), loadNotify()]);
  const sending = { off: "off, nothing is sent on an escalation", test: "on test", on: "on" }[notify.mode];
  const user = session?.user;
  const mayChange = !!user && !viewOnly(user) && canWrite(user, "/purchase");
  const count = (st: string) => lines.filter((l) => l.status === st).length;
  // Who and after how many days: Masters > Escalation matrix.
  const rule = levels.length
    ? `A PO line with GRN pending is escalated ${levels.map((l, i) => (i ? `then to ${l.to} once due date + ${l.afterDays} days is over without ${levels[i - 1].to}'s confirmation` : `to ${l.to} once its due date + ${l.afterDays} days is over`)).join(", ")}`
    : "Nobody is set for this escalation yet: add the levels on Masters, Escalation matrix";
  return (
    <FlowFrame>
      <FlowPage
        title="GRN pending · Drum material"
        subtitle={rule}
        updated={`${asOf ? `Power BI purchase history and ERP GRNs read ${asOf.slice(0, 16).replace("T", " ")} UTC` : "PO lines not read yet: npm run sync:drum-stock on the LAN"} · Mail and WhatsApp: ${sending}`}
      >
        <Panel
          id="po"
          title="Drum material PO lines"
          subtitle={`${count("To escalate")} to escalate · ${count("Escalated, not confirmed")} escalated, not confirmed · ${count("Confirmed")} confirmed · ${count("Overdue")} overdue, not yet to escalate · GRN done is an estimate: the item's ERP GRNs counted against the oldest PO first`}
        >
          <EscalationTable
            table={await tableProps({ name: "dp-po-lines", machineCode: "ALL", plant: "kgp", initialFilters: { status: ["To escalate", "Escalated, not confirmed", "Confirmed", "Overdue"] } })}
            mayChange={mayChange}
          />
        </Panel>
      </FlowPage>
    </FlowFrame>
  );
}
