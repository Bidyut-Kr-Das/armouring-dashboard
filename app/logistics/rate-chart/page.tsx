import { connection } from "next/server";
import { auth } from "@/auth";
import { FlowPage } from "@/components/flow/page";
import { ServerTable } from "@/components/table/server-table";
import { canWrite } from "@/lib/access/pages";
import { FlowFrame } from "../../flow/_frame";
import { saveDelivery } from "./actions";

export const metadata = { title: "Rate chart" };
export const instant = false;

// 9 Dispatch instruction > Logistics > Rate chart (user, 16-Dec-26): the transporter delivery log in the shared table (lib/tables/defs-logistics.ts).
// The figures over the table filter it (Pending, Delivered, Not in ERP yet). Who may change the page edits the cells the
// transporter app let its users edit (whoever may change the Logistics desk: the Logistics role, the admin, developers).
export default async function RateChartPage() {
  await connection();
  const mayEdit = canWrite((await auth())?.user, "/logistics");
  return (
    <FlowFrame>
      <FlowPage title="Rate chart" subtitle="Deliveries by transporter, linked to their invoice, DI and FO">
        <ServerTable name="deliveries" machineCode="LOGISTICS" plant="kgp" edit={mayEdit ? { key: "id", save: saveDelivery, refresh: ["invoiceNo", "status"] } : undefined} />
      </FlowPage>
    </FlowFrame>
  );
}
