import { connection } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FlowPage } from "@/components/flow/page";
import { buttonClass } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { NotConnected } from "@/components/ui/not-connected";
import { db } from "@/lib/db";
import { marketingPage } from "@/lib/marketing/pages";
import { NOT_READY, ready } from "@/lib/marketing/read";
import { prismaDb } from "@/lib/tender/sql";
import { requireFlowUser } from "../../flow/_auth";
import { FlowFrame } from "../../flow/_frame";
import { createCertRequestsAction } from "../actions";
import { MarketingTable, Notice, one, type Search } from "../_parts";

export const metadata = { title: "Marketing" };
export const instant = false;

/** One list page of the Marketing module (lib/marketing/pages.ts): its shared tables, signed-in readers only. */
export default async function MarketingListPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Search }) {
  await connection();
  const { slug } = await params;
  const page = marketingPage(slug);
  if (!page) notFound();
  await requireFlowUser(`/marketing/${slug}`);
  const sp = await searchParams;
  const there = await ready(prismaDb(db), page.needs);
  return (
    <FlowFrame>
      <FlowPage title={page.label} subtitle={page.summary}>
        <Notice error={one(sp.error)} ok={one(sp.ok)} />
        {page.see && (
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-label">
            <span className="text-ink-2">Kept on their own pages:</span>
            {page.see.map((s) => <Link key={s.href} href={s.href} className="font-medium text-accent-ink hover:underline">{s.label}</Link>)}
          </p>
        )}
        {!there ? (
          <NotConnected message={NOT_READY(page.migration)}>The page shows its lists once the migration is applied. Nothing is shown as 0 until then.</NotConnected>
        ) : (
          page.panels.map((panel) => (
            <MarketingTable key={panel.table} panel={panel}>
              {panel.table === "mkt-cert-requests" && (
                <form action={createCertRequestsAction} className="mb-3 flex flex-wrap items-end gap-3">
                  <Field label="Customer contains (blank = every customer)"><Input name="party" className="sm:w-72" /></Field>
                  <button type="submit" className={buttonClass()}>Create requests for past supplies without a certificate</button>
                </form>
              )}
            </MarketingTable>
          ))
        )}
      </FlowPage>
    </FlowFrame>
  );
}
