import { connection } from "next/server";
import { auth } from "@/auth";
import { FlowPage } from "@/components/flow/page";
import { tableProps } from "@/components/table/server-table";
import { Panel } from "@/components/ui/panel";
import { canWrite } from "@/lib/access/pages";
import { viewOnly } from "@/lib/access/roles";
import { loadPoStates } from "@/lib/drum-purchase/po";
import { FlowFrame } from "../../../flow/_frame";
import { EscalationTable } from "./_parts";

// Purchase > Packing material > Drum (user, 22-Dec-26): the drum material PO lines with GRN pending and the PO delivery
// escalation matrix (MD brief, 22-Dec-26; lib/drum-purchase/po.ts). Whoever can change the Purchase page says he has
// escalated a late PO; the level's own people (drum purchase settings) confirm it reached them.
export const metadata = { title: "Purchase – Drum GRN pending" };
export const instant = false;

export default async function PurchaseDrumPage() {
  await connection();
  const [session, { lines, settings, asOf }] = await Promise.all([auth(), loadPoStates()]);
  const user = session?.user;
  const able = !!user && !viewOnly(user);
  const email = (user?.email ?? "").toLowerCase();
  const mine = able ? settings.escalation.flatMap((l, i) => (l.emails.some((e) => e.toLowerCase() === email) ? [i + 1] : [])) : [];
  const count = (st: string) => lines.filter((l) => l.status === st).length;
  const rule = settings.escalation.map((l, i, all) => (i ? `then to ${l.to} once due date + ${l.afterDays} days is over without ${all[i - 1].to}'s confirmation` : `to ${l.to} once its due date + ${l.afterDays} days is over`)).join(", ");
  return (
    <FlowFrame>
      <FlowPage
        title="GRN pending · Drum material"
        subtitle={`A PO line with GRN pending is escalated ${rule}`}
        updated={asOf ? `Power BI purchase history and ERP GRNs read ${asOf.slice(0, 16).replace("T", " ")} UTC` : "PO lines not read yet: npm run sync:drum-stock on the LAN"}
      >
        <Panel
          id="po"
          title="Drum material PO lines"
          subtitle={`${count("To escalate")} to escalate · ${count("Escalated, not confirmed")} escalated, not confirmed · ${count("Confirmed")} confirmed · ${count("Overdue")} overdue, not yet to escalate · GRN done is an estimate: the item's ERP GRNs counted against the oldest PO first`}
        >
          <EscalationTable
            table={await tableProps({ name: "dp-po-lines", machineCode: "ALL", plant: "kgp", initialFilters: { status: ["To escalate", "Escalated, not confirmed", "Confirmed", "Overdue"] } })}
            raise={able && canWrite(user, "/purchase")}
            mine={mine}
          />
        </Panel>
      </FlowPage>
    </FlowFrame>
  );
}
