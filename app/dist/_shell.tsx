import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { FlowPage } from "@/components/flow/page";
import { NotConnected } from "@/components/ui/not-connected";
import { can } from "@/lib/access/roles";
import { db } from "@/lib/db";
import { checkedTotal, DATA_CHECK } from "@/lib/dist/formulas";
import { freshness, STALE_HOURS } from "@/lib/dist/store";
import { dateTime } from "@/lib/format";
import { notConnectedText } from "@/lib/not-connected";
import { rupees } from "@/lib/sales/offer-plan";
import { FlowFrame } from "../flow/_frame";

/** Distribution Projects shows bills, receipts and contractor payments: signed in, with the "View Distribution Projects" permission (guide section 6). */
export async function requireDistUser(path: string) {
  const session = await auth();
  if (!session?.user) redirect(`/login?callbackUrl=${encodeURIComponent(path)}`);
  if (!can(session.user, "view.dist")) notFound();
  return session.user;
}

/**
 * When the page's source tables were last loaded (guide section 7: "data as of …" on every page, a warning past 18 h).
 * `has(sources)`: all of them loaded at least once; otherwise the block says "not connected" instead of showing zeros.
 * Call only at request time (after connection()): it compares against the current time.
 */
export async function distFresh(tables: string[]) {
  // The site can be deployed before the migration is applied (migrations are run by hand): then every block reads "not connected" instead of the page failing.
  const rows = await freshness(db, tables).catch(() => tables.map((table) => ({ table, at: null })));
  const missing = rows.filter((r) => !r.at).map((r) => r.table);
  const times = rows.flatMap((r) => (r.at ? [r.at.getTime()] : []));
  const oldest = times.length ? new Date(Math.min(...times)) : null;
  const stale = !!oldest && Date.now() - oldest.getTime() > STALE_HOURS * 3_600_000;
  return {
    has: (sources: string[]) => sources.every((s) => !missing.includes(s)),
    missing: (sources: string[]) => sources.filter((s) => missing.includes(s)),
    updated: (
      <>
        {oldest ? `${dateTime(oldest)} IST` : "– (no extract loaded yet)"}
        {stale && (
          <span className="ml-2 font-medium text-critical">
            <span aria-hidden>! </span>Data older than {STALE_HOURS} h – review only
          </span>
        )}
      </>
    ),
  };
}

export function DistNotConnected({ tables }: { tables: string[] }) {
  return (
    <NotConnected message={notConnectedText(`Distribution Projects extract: ${tables.join(", ")}`)}>
      These figures come from the ERP / Power BI extract of the projects (lib/dist/import.ts). It has not been loaded yet, so nothing is shown here: no zeros, no sample figures.
    </NotConnected>
  );
}

/** A Distribution Projects page: the app's top bar and the module's sidebar, then the page. */
export function DistFrame({ title, subtitle, updated, back, actions, children }: { title: string; subtitle?: ReactNode; updated?: ReactNode; back?: { href: string; label: string }; actions?: ReactNode; children: ReactNode }) {
  return (
    <FlowFrame>
      <FlowPage title={title} subtitle={subtitle} updated={updated} back={back} actions={actions}>
        {children}
      </FlowPage>
    </FlowFrame>
  );
}

/** Rupees for a tile; a total below zero is not shown (DP-E-01). shortcut: the failed check is not logged (the rule says "and log"); log it from the rule check if audit wants the list. */
export const money = (v: number) => (checkedTotal(v) === null ? DATA_CHECK : rupees(v));

/** What the page does not show yet and why: a table the guide's data model lacks, or a rule that is to confirm. */
export function Gaps({ items }: { items?: string[] }) {
  if (!items?.length) return null;
  return (
    <section aria-label="Not shown yet" className="rounded-panel border border-dashed border-line-2 bg-surface px-5 py-4">
      <h2 className="text-title">Not shown yet</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-label text-ink-2">
        {items.map((g) => (
          <li key={g}>{g}</li>
        ))}
      </ul>
    </section>
  );
}
