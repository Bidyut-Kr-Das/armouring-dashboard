import { auth } from "@/auth";
import { InnerTabs } from "@/components/flow/page";
import { tableProps } from "@/components/table/server-table";
import { canWrite } from "@/lib/access/pages";
import { closeDue } from "@/lib/freight/auction";
import { syncLoads } from "@/lib/freight/loads";
import { FREIGHT_TABLES } from "@/lib/tables/defs-freight";
import { HistoryTable, LoadsTable, TransportersTable } from "./_auction-tables";

const TABS = [
  { id: "loads", label: "Loads", table: "tq-log-auction" },
  { id: "transporters", label: "Transporters", table: "tq-log-auction-transporters" },
  { id: "history", label: "History", table: "tq-log-auction-history" },
] as const;

/**
 * Freight auction (user, 16-Dec-26; replaces SuperProcure): the pending requisitions, auctioned to transporters, then allotted,
 * given their FO and truck numbers. Everyone who opens the Logistics pages sees it; those who may change them run it.
 */
export async function AuctionDesk({ tab }: { tab: unknown }) {
  const at = TABS.find((t) => t.id === tab) ?? TABS[0];
  const mayEdit = canWrite((await auth())?.user, "/logistics");
  try {
    await closeDue();
    if (at.id === "loads") await syncLoads();
  } catch (e) {
    console.error("[freight auction]", e); // the page still shows what is stored
  }
  const props = await tableProps({ def: FREIGHT_TABLES[at.table], machineCode: "FLOW", plant: "kgp", ...(at.id !== "history" && { rowEvent: `freight-${at.id}` }) });
  return (
    <>
      <InnerTabs label="Freight auction" tabs={[...TABS]} current={at.id} href={(t) => `?tab=${t.id}`} />
      {at.id === "loads" ? <LoadsTable key={at.id} props={props} mayEdit={mayEdit} /> : at.id === "transporters" ? <TransportersTable key={at.id} props={props} mayEdit={mayEdit} /> : <HistoryTable key={at.id} props={props} />}
    </>
  );
}
