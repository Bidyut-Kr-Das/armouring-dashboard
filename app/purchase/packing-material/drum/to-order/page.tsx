import { connection } from "next/server";
import { auth } from "@/auth";
import { FlowPage } from "@/components/flow/page";
import { tableProps } from "@/components/table/server-table";
import { Panel } from "@/components/ui/panel";
import { canWrite } from "@/lib/access/pages";
import { viewOnly } from "@/lib/access/roles";
import { loadToOrder } from "@/lib/drum-purchase/orders-load";
import { FlowFrame } from "../../../../flow/_frame";
import { ToOrderTable } from "../_orders";

// Purchase > Packing material > Drum > Orders to place (guide of 23-Dec-26, 3.3): the purchase person's daily list. Approved
// requisitions with quantity not yet ordered, both plants, most urgent first; "Place order" opens the order form.
export const metadata = { title: "Purchase – Drum orders to place" };
export const instant = false;

export default async function DrumToOrderPage() {
  await connection();
  const [session, desk] = await Promise.all([auth(), loadToOrder()]);
  const user = session?.user;
  const mayChange = !!user && !viewOnly(user) && canWrite(user, "/purchase");
  const count = (u: string) => desk.rows.filter((r) => r.urgency === u).length;
  return (
    <FlowFrame>
      <FlowPage
        title="Orders to place · Drum material"
        subtitle="Approved requisitions with quantity not yet ordered, both plants, most urgent first. To order = approved quantity − delivered in the sheet − already ordered. Order by = needed by − the suggested vendor's delivery days (the master, else the default); with no delivery days known, the needed-by date itself. One requisition can be split over vendors: it leaves this list once fully ordered."
      >
        <Panel id="to-order" title="Orders to place" subtitle={`${desk.rows.length} requisitions · ${count("Late")} late · ${count("Order today")} to order today · ${count("This week")} this week · ${count("No date")} with no date`}>
          <ToOrderTable table={await tableProps({ name: "dp-po-to-order", machineCode: "ALL", plant: "kgp" })} mayChange={mayChange} desk={desk} />
        </Panel>
      </FlowPage>
    </FlowFrame>
  );
}
