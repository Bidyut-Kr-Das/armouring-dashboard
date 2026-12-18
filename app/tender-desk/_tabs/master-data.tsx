import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ServerTable } from "@/components/table/server-table";
import { Stat } from "@/components/ui/panel";
import { prisma } from "@/lib/tenderexec/prisma";
import { getMasterDataCounts } from "@/lib/tenderexec/master-data";
import type { StageTabs } from "./index";

const n = (v: number | undefined) => (v === undefined ? "–" : v.toLocaleString("en-IN"));
const LINK = "inline-flex items-center gap-1 font-medium text-accent-ink hover:underline";
const TILE = "rounded-md border border-line-2 bg-surface px-3 py-2";

/**
 * The source's components/v3/master-data/overview.tsx, short: the figures the app's tables answer and where each record lives.
 * Supply history and performance certificates are the Masters pages (/masters/supply-history, /masters/performance), not repeated here.
 */
async function Overview() {
  // The figures need the tender desk's write grant (lib/tenderexec/master-data.ts); a reader sees dashes.
  const [c, boms] = await Promise.all([getMasterDataCounts().catch(() => null), prisma.bom.count().catch(() => undefined)]);
  const chain = [
    { name: "Supply history", value: c?.supplies, what: "Invoices and dispatches from the ERP sale bills", href: "/masters/supply-history" },
    { name: "Performance certificates", value: c?.certificates, what: "Issued by the utility, linked by PO number", href: "/masters/performance" },
    { name: "Type tests", value: c?.typeTests, what: "Lab reports by item code, with validity", href: "?tab=type-tests" },
    { name: "BOM", value: boms, what: "Bill of materials per item and BOM id", href: "?tab=bom" },
  ];
  return (
    <div className="grid max-w-5xl gap-5">
      <p className="max-w-3xl text-ink-2">
        One place for every document and figure a tender asks for. Experience is one linked chain: a supply links to its PO, its performance
        certificate and the type test that covered the item.
      </p>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-2" role="status">
        <div className={TILE}><Stat label="Type tests expired" value={n(c?.expired)} tone={c?.expired ? "critical" : undefined} /></div>
        <div className={TILE}><Stat label="Expiring in 60 days" value={n(c?.expiring)} tone={c?.expiring ? "warning" : undefined} /></div>
        <div className={TILE}><Stat label="Certificates read" value={n(c?.certificatesRead)} note={c ? `of ${n(c.certificates)}: PO no. and issue date` : undefined} /></div>
        <div className={TILE}><Stat label="Purchase orders" value={n(c?.purchaseOrders)} note="distinct party ref nos" /></div>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {chain.map((x) => (
          <li key={x.name} className={TILE}>
            <Link href={x.href} className={LINK}>
              {x.name} <ChevronRight className="size-3.5" aria-hidden />
            </Link>
            <div className="num text-title font-semibold">{n(x.value)}</div>
            <div className="text-xs text-ink-2">{x.what}</div>
          </li>
        ))}
      </ul>
      <p className="text-xs text-ink-2">
        Flags: {n(c?.suppliesWithoutCertificate)} supply rows with no performance certificate; {n(c?.certificatesUnlinked)} certificates with
        no matching PO in supply history; {n(c?.itemsUntested)}
        {c ? ` of ${n(c.itemsSupplied)}` : ""} supplied items with no type test on record.
        {!c && " Figures need the tender desk's write grant."}
      </p>
    </div>
  );
}

export const MASTER_DATA_TABS: StageTabs = {
  overview: async () => <Overview />,
  bom: async () => <ServerTable name="tx-bom" machineCode="FLOW" plant="kgp" />,
  "type-tests": async () => <ServerTable name="tx-type-tests" machineCode="FLOW" plant="kgp" />,
};
