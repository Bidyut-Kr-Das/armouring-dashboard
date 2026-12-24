import { connection } from "next/server";
import { auth } from "@/auth";
import { FlowPage, InnerTabs } from "@/components/flow/page";
import { tableProps } from "@/components/table/server-table";
import { Panel } from "@/components/ui/panel";
import { canWrite } from "@/lib/access/pages";
import { viewOnly } from "@/lib/access/roles";
import { plantToday } from "@/lib/club/load";
import { loadOpenLines, loadToCheck } from "@/lib/drum-purchase/orders-load";
import { PLANT_NAME } from "@/lib/drum-purchase/settings";
import { FlowFrame } from "../../../../flow/_frame";
import { ArrivedButton, CheckTable, ReceiptsTable, type LineChoice } from "../_orders";
import { syncNote } from "../_sync";

// Purchase > Packing material > Drum > Receipts (guide of 23-Dec-26, 3.5): the arrivals typed in by purchase or stores,
// each matched to its ERP GRN when that comes (the two are never added together: lib/drum-purchase/receipts.ts), and
// "To check": what the app could not settle by itself.
export const metadata = { title: "Purchase – Drum receipts" };
export const instant = false;

const TABS = [
  { id: "received", label: "Received" },
  { id: "check", label: "To check" },
];

export default async function DrumReceiptsPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  await connection();
  const [session, open, check, sync, asked] = await Promise.all([auth(), loadOpenLines(), loadToCheck(), syncNote(), searchParams]);
  const user = session?.user;
  const mayChange = !!user && !viewOnly(user) && canWrite(user, "/purchase");
  const tab = TABS.find((t) => t.id === asked.tab)?.id ?? "received";
  const tabs = TABS.map((t) => (t.id === "check" ? { ...t, label: `To check (${check.length})` } : t));
  const lines: LineChoice[] = open.map((l) => ({ lineId: l.lineId, itemCode: l.itemCode, label: `${l.poNo ?? "no PO yet"} · ${l.vendor} · ${l.item} · balance ${l.balance} ${l.unit} · ${PLANT_NAME[l.plant]} (${l.orderNo})` }));
  const n = (reason: string) => check.filter((c) => c.reason === reason).length;
  const all = { machineCode: "ALL", plant: "kgp" } as const; // both plants, one list
  return (
    <FlowFrame>
      <FlowPage
        title="Receipts · Drum material"
        subtitle="Material arrived is typed in here on its order line and counts at once on the order, provisional. When the ERP GRN of the same PO and item comes with the same quantity, the two are matched and the GRN quantity counts; anything else waits in To check. The requirement board counts GRNs only, because ERP stock rises only at GRN."
        updated={sync}
        actions={mayChange ? <ArrivedButton lines={lines} today={plantToday()} /> : undefined}
      >
        <InnerTabs label="Receipts" tabs={tabs} current={tab} href={(t) => `?tab=${t.id}`} />
        {tab === "received" ? (
          <Panel id="received" title="Received" subtitle="Arrivals typed in, newest first, with the GRN each is matched to">
            <ReceiptsTable table={await tableProps({ name: "dp-po-receipts", ...all })} mayChange={mayChange} />
          </Panel>
        ) : (
          <Panel id="check" title="To check" subtitle={`${n("Arrival without GRN")} arrivals without GRN · ${n("Quantity differs")} where the quantity differs · ${n("GRN without order")} GRNs without order · ${n("Excess received")} received in excess`}>
            <CheckTable table={await tableProps({ name: "dp-po-check", ...all })} mayChange={mayChange} lines={lines} />
          </Panel>
        )}
      </FlowPage>
    </FlowFrame>
  );
}
