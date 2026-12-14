import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ServerTable } from "@/components/table/server-table";
import { Panel } from "@/components/ui/panel";
import { distPage } from "@/lib/dist/pages";
import type { TableName } from "@/lib/tables/defs";
import { DistFrame, distFresh, DistNotConnected, Gaps, requireDistUser } from "../_shell";

export const metadata = { title: "Distribution projects" };
export const instant = false;

/**
 * One Distribution Projects page (lib/dist/pages.ts): its shared tables, each opening on all projects with no filter
 * (guide ground rule 6), then what the page cannot show yet. A block whose source was never loaded says so.
 */
export default async function DistSlugPage({ params }: { params: Promise<{ slug: string }> }) {
  await connection();
  const { slug } = await params;
  const page = distPage(slug);
  if (!page) notFound();
  await requireDistUser(`/dist/${slug}`);
  const fresh = await distFresh([...new Set(page.panels.flatMap((p) => p.sources))]);
  return (
    <DistFrame
      title={page.label}
      subtitle={
        <>
          {page.summary} All projects are shown; choose filters in the table. From Power BI “Project Payment Followup”: {page.powerBi}.
        </>
      }
      updated={page.panels.length ? fresh.updated : undefined}
    >
      {page.panels.map((p) => (
        <Panel key={`${p.table}:${p.key ?? ""}`} id={`${p.table}-${p.key ?? "all"}`} title={p.title} subtitle={p.subtitle}>
          {fresh.has(p.sources) ? <ServerTable name={p.table as TableName} machineCode="DIST" plant="kgp" scopeKey={p.key} /> : <DistNotConnected tables={fresh.missing(p.sources)} />}
        </Panel>
      ))}
      <Gaps items={page.gaps} />
    </DistFrame>
  );
}
