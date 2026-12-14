import Link from "next/link";
import { tableProps } from "@/components/table/server-table";
import { buttonClass } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import type { MarketingPanel } from "@/lib/marketing/pages";
import { istToday } from "@/lib/marketing/rules";
import { TABLES, type TableName } from "@/lib/tables/defs";
import { FlowTable } from "../flow/_table";

export type Search = Promise<Record<string, string | string[] | undefined>>;
export const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

/** What the last action said: an error, or a short confirmation. */
export function Notice({ error, ok }: { error?: string; ok?: string }) {
  return (
    <>
      {error && <p role="alert" className="rounded-control border border-critical px-3 py-2 text-label text-critical">{error}</p>}
      {ok && <p role="status" className="rounded-control border border-line px-3 py-2 text-label">{ok}</p>}
    </>
  );
}

/**
 * One Marketing list: the shared table. `scopeKey` is the tender on a tender's own lists; otherwise today's IST date,
 * so "days left" and "reminder due" turn over at midnight IST even on the cached first page (guide §13.2).
 */
export async function MarketingTable({ panel, scopeKey, filters, sort, children }: { panel: MarketingPanel; scopeKey?: string; filters?: Record<string, string[]>; sort?: { key: string; dir: "asc" | "desc" }; children?: React.ReactNode }) {
  const name = panel.table as TableName;
  const props = await tableProps({
    name,
    machineCode: "FLOW",
    plant: "kgp",
    scopeKey: scopeKey ?? istToday(),
    initialFilters: filters,
    initialSort: sort,
    rowLink: panel.rowPath ? { path: panel.rowPath, key: "id" } : panel.edit ? { path: `/marketing/edit/${panel.edit}`, key: "id" } : undefined,
  });
  const add = panel.add && `/marketing/edit/${panel.add.register}/new${panel.add.preset ? `?${new URLSearchParams(panel.add.preset)}` : ""}`;
  return (
    <Panel title={TABLES[name].title} subtitle={panel.note} aside={add && <Link href={add} className={buttonClass()}>{panel.add!.label}</Link>}>
      {children}
      <FlowTable props={props} external={panel.links} />
    </Panel>
  );
}
