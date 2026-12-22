import { connection } from "next/server";
import { InnerTabs } from "@/components/flow/page";
import { Panel } from "@/components/ui/panel";
import { ServerTable } from "@/components/table/server-table";
import { loadGrnPending } from "@/lib/drum-purchase/po";
import { PLANT_NAME, type DpPlant } from "@/lib/drum-purchase/settings";
import { plantOf } from "@/lib/plant-request";
import { DrumShell } from "../_shell";

// Pending GRN of drum material against the production orders (user 22-Dec-26): a production order line fed by a
// pending PO is escalated when the PO due date + grace days falls after its drum ready-by date − escalateBeforeDays.
export const metadata = { title: "Drum purchase – GRN pending" };
export const instant = false;

export default async function DrumGrnPage({ params, searchParams }: { params: Promise<{ plant: string }>; searchParams: Promise<{ tab?: string | string[] }> }) {
  await connection();
  const plant = await plantOf(params);
  const dp: DpPlant = plant === "dhulagori" ? "dhulagori" : "kgp";
  const { rows, pos, settings, asOf } = await loadGrnPending(dp);
  const count = (st: string) => rows.filter((r) => r.status === st).length;
  const pending = pos.filter((p) => p.pending > 0);
  // One table per tab (user, 15-Dec-26).
  const tabs = [{ id: "orders", label: "Production orders" }, { id: "po", label: "PO lines" }];
  const tab = (await searchParams).tab === "po" ? "po" : "orders";
  return (
    <DrumShell
      plant={plant}
      title={`GRN pending · ${PLANT_NAME[dp]}`}
      subtitle={`Each production order's flanges come from stock first, then from the pending PO lines of that flange, earliest due date first. Escalate when PO due date + ${settings.graceDays} days falls after the drum ready-by date − ${settings.escalateBeforeDays} days. Ordered quantity and due date: Power BI purchase history (Power BI Master Data sheet). GRN done: ERP GRNs of the item this financial year, counted against the oldest PO first, so a PO's GRN figure is an estimate until the ERP gives GRNs by PO number.`}
      updated={asOf ? `PO lines read ${asOf.slice(0, 16).replace("T", " ")} UTC (npm run sync:drum-stock)` : "PO lines not read yet: npm run sync:drum-stock on the LAN"}
    >
      <InnerTabs label="Tables" tabs={tabs} current={tab} href={(t) => `?tab=${t.id}`} />
      {tab === "orders" ? (
        <Panel id="orders" title="Production orders fed by a pending GRN" subtitle={`${count("Escalate")} to escalate · ${count("No PO")} with no PO for the rest · ${count("On time")} on time`}>
          <ServerTable name="dp-grn-pending" machineCode={dp.toUpperCase()} />
        </Panel>
      ) : (
        <Panel id="po" title="Drum material PO lines" subtitle={`${pending.length} PO lines with GRN pending, ${Math.round(pending.reduce((a, p) => a + p.pending, 0))} in all · both plants (the purchase history gives no plant)`}>
          <ServerTable name="dp-po-lines" machineCode="ALL" plant={plant} initialFilters={{ status: ["Pending", "Part received"] }} />
        </Panel>
      )}
    </DrumShell>
  );
}
