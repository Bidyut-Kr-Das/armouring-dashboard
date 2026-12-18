import { connection } from "next/server";
import { MainNav } from "@/components/dash/main-nav";
import { PageHeader } from "@/components/ui/page-header";
import { dbFor } from "@/lib/db";
import { LAST_SYNC_MS } from "@/lib/cards/load";
import { auth } from "@/auth";
import { SyncButton } from "./sync-button";
import { noSources, PLANTS } from "@/lib/plants";
import { Empty } from "@/components/ui/feedback";
import { plantOf } from "@/lib/plant-request";
import { tableProps } from "@/components/table/server-table";
import { MISC_TABLES } from "@/lib/tables/defs-misc";
import { HT_TABLES } from "@/lib/tables/defs-ht";
import { ConnectorsTable } from "./_connectors-table";
import { fullAccess } from "@/lib/access/roles";
import { InnerTabs } from "@/components/flow/page";
import { ServerTable } from "@/components/table/server-table";
import { saveConnector } from "./actions";

// Every Google Sheet the sync reads, and when each was last read without error (sync_runs). Admins can sync now.
export const metadata = { title: "Connectors" };
export const instant = false;
// A full sync (all sheets + SFG, no cards) can take a while: same limit as the scheduled job.
export const maxDuration = 300;

export default async function ConnectorsPage({ params, searchParams }: PageProps<"/[plant]/connectors">) {
  await connection();
  const plant = await plantOf(params);
  const db = dbFor(plant);
  const [took, session] = await Promise.all([db.setting.findUnique({ where: { key: LAST_SYNC_MS }, select: { value: true } }), auth()]);
  const estimateMs = typeof took?.value === "number" ? took.value : null;
  const canSync = fullAccess(session?.user?.role); // only the admin and the developers sync (user, 15-Dec-26)
  const sources = !!PLANTS[plant].sources;
  // Inner tabs, one table each: the sheets, and every sync job with its On / Off switch (user, 18-Dec-26).
  const tab = (await searchParams).tab === "jobs" ? "jobs" : "sheets";

  return (
    <>
      <header className="sticky top-(--bar,0px) z-20 border-b border-line-2 bg-surface">
        <MainNav plant={plant} active="/connectors" />
      </header>
      <main className="w-full flex-1 space-y-6 px-4 pb-16 pt-6 sm:px-6">
        <PageHeader
          title="Connected sheets"
          subtitle={
            plant === "dhulagori"
              ? "What the Poly Park sync reads from the SFG Data API (Sync now or npm run sync:polypark: the same sync; a new card version only when the plan changed). Last refreshed is the last read without error (IST)."
              : `Google Sheets the sync reads. Last refreshed is the last time a sheet was read without error (IST). The sheets also sync on a schedule${canSync ? "" : "; sign in as the admin or a developer to sync now"}.`
          }
          actions={
            (sources || plant === "dhulagori") &&
            canSync && <SyncButton estimateMs={estimateMs} />
          }
        />
        <InnerTabs label="Tables" tabs={[{ id: "sheets", label: "Sheets" }, { id: "jobs", label: "Sync jobs" }]} current={tab} href={(t) => `?tab=${t.id}`} />
        {tab === "jobs" ? (
          <ServerTable name="sync-jobs" machineCode="CONNECTORS" plant="kgp" edit={canSync ? { key: "id", save: saveConnector, refresh: ["state"] } : undefined} />
        ) : sources ? (
          // Read per request (def, not name): a sync shows at once.
          <ConnectorsTable props={await tableProps({ def: MISC_TABLES.connectors, machineCode: plant.toUpperCase() })} />
        ) : plant === "dhulagori" ? (
          <ConnectorsTable props={await tableProps({ def: HT_TABLES["dg-connectors"], machineCode: "DHULAGORI" })} />
        ) : (
          <Empty>{noSources(plant)} Its Club &amp; Run is kept in this app.</Empty>
        )}
      </main>
    </>
  );
}
