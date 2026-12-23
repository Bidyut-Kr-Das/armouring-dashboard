import { auth } from "@/auth";
import { InnerTabs } from "@/components/flow/page";
import { tableProps } from "@/components/table/server-table";
import { canWrite } from "@/lib/access/pages";
import { db } from "@/lib/db";
import { closeDue } from "@/lib/freight/auction";
import { syncLoads } from "@/lib/freight/loads";
import { mayRunSwitch, whatsapp } from "@/lib/freight/whatsapp";
import { COMPANY_SQL, FREIGHT_TABLES } from "@/lib/tables/defs-freight";
import { Prisma } from "@/lib/generated/prisma/client";
import { prismaDb } from "@/lib/tender/sql";
import { lastTruckSync, syncTruckSheet } from "@/lib/tender/sync/truck";
import { HistoryTable, LoadsTable, TransportersTable } from "./_auction-tables";

const TABS = [
  { id: "loads", label: "Loads", table: "tq-log-auction" },
  { id: "transporters", label: "Transporters", table: "tq-log-auction-transporters" },
  { id: "history", label: "History", table: "tq-log-auction-history" },
] as const;

const FRESH_MS = 10 * 60_000;
let copying: Promise<unknown> | null = null; // readers who open the page together share one copy

/** A sheet copy older than 10 minutes is taken again before the list is shown (about 10 s); if that fails or is slow, the last copy stands. */
async function freshSheet() {
  const last = await lastTruckSync(prismaDb(db));
  if (last && Date.now() - last.getTime() < FRESH_MS) return;
  copying ??= syncTruckSheet(prismaDb(db, 120_000)).catch((e) => console.error("[truck sheet auto]", e)).finally(() => { copying = null; });
  await Promise.race([copying, new Promise((r) => setTimeout(r, 30_000))]);
}

/**
 * Freight auction (user, 16-Dec-26; replaces SuperProcure): the pending requisitions, auctioned to transporters, then allotted,
 * given their FO and truck numbers. Everyone who opens the Logistics pages sees it; those who may change them run it.
 */
const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");

export async function AuctionDesk({ tab, company, from, to }: { tab: unknown; company?: unknown; from?: unknown; to?: unknown }) {
  const at = TABS.find((t) => t.id === tab) ?? TABS[0];
  const user = (await auth())?.user;
  const mayEdit = canWrite(user, "/logistics");
  const wa = at.id === "loads" && (await mayRunSwitch(user)) ? await whatsapp() : null; // the switch: admin, developers, freight auction admins
  try {
    await closeDue();
    if (at.id === "loads") { await freshSheet(); await syncLoads(); }
  } catch (e) {
    console.error("[freight auction]", e); // the page still shows what is stored
  }
  // The company dropdown (user, 18-Dec-26): the companies that have a load, and the one chosen in ?company=.
  const companies = at.id === "loads" ? (await db.$queryRaw<{ name: string }[]>(Prisma.sql`SELECT DISTINCT ${COMPANY_SQL} AS name FROM fd_load l ORDER BY 1`)).map((c) => c.name) : [];
  const chosen = typeof company === "string" && companies.includes(company) ? company : "";
  const props = await tableProps({ def: FREIGHT_TABLES[at.table], machineCode: "FLOW", plant: "kgp", ...(chosen && { initialFilters: { company: [chosen] } }),
    // the Requirement date From / To above the Loads table (user, 23-Dec-26): the column's own date filter, opened with it
    ...(at.id === "loads" && (day(from) || day(to)) && { initialRange: { requiredDate: { ...(day(from) && { ge: day(from) }), ...(day(to) && { le: day(to) }) } } }), ...(at.id !== "history" && { rowEvent: `freight-${at.id}` }) });
  return (
    <>
      <InnerTabs label="Freight auction" tabs={[...TABS]} current={at.id} href={(t) => `?tab=${t.id}`} />
      {at.id === "loads" ? <LoadsTable key={`${at.id}-${chosen}-${day(from)}-${day(to)}`} props={props} mayEdit={mayEdit} wa={wa} companies={companies} company={chosen} from={day(from)} to={day(to)} /> : at.id === "transporters" ? <TransportersTable key={at.id} props={props} mayEdit={mayEdit} /> : <HistoryTable key={at.id} props={props} />}
    </>
  );
}
