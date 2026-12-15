import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/page-header";

/** A Business Flow page: the page header, then its blocks. */
export function FlowPage({ title, subtitle, updated, back, actions, children }: { title: string; subtitle?: ReactNode; updated?: ReactNode; back?: { href: string; label: string }; actions?: ReactNode; children: ReactNode }) {
  return (
    <main className="w-full flex-1 space-y-6 px-4 py-6 sm:px-6">
      <PageHeader title={title} subtitle={subtitle} updated={updated} back={back} actions={actions} />
      {children}
    </main>
  );
}

/**
 * A row of filter badges (period, grouping, person): plain links, so it works without JavaScript. The chosen one is
 * tinted blue with a blue border, never a solid fill (user, 15-Dec-26: badges, not tabs). `count` shows as its own chip.
 */
export function LinkSwitch({ label, options, current }: { label: string; options: { value: string; label: string; href: string; count?: number }[]; current: string }) {
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-label font-medium text-ink-2">{label}</span>
      {options.map((o) => {
        const on = o.value === current;
        return (
          <Link
            key={o.value}
            href={o.href}
            aria-current={on ? "true" : undefined}
            className={`press ease-move inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-label ${on ? "border-accent bg-accent-soft font-semibold text-accent-ink" : "border-line bg-surface text-ink-2 hover:border-accent hover:text-accent-ink"}`}
          >
            {o.label}
            {o.count !== undefined && <span className={`num rounded-full px-1.5 text-xs font-semibold ${on ? "bg-surface text-accent-ink" : "bg-hover text-ink"}`}>{o.count.toLocaleString("en-IN")}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

/** A red-flag count: word and icon, never colour alone. Zero reads as plain "None". */
export function RedCount({ n, word = "red" }: { n: number; word?: string }) {
  if (!n) return <span className="text-caption text-ink-2">No {word}</span>;
  return (
    <span className="inline-flex items-center gap-1 rounded-control bg-critical-bg px-1.5 py-0.5 text-caption font-semibold text-critical">
      <span aria-hidden>!</span>
      {n.toLocaleString("en-IN")} {word}
    </span>
  );
}

/** The page's inner tab row: one table per tab (CLAUDE.md, one table per page). Plain links, so it works without JavaScript. */
export function InnerTabs<T extends { id: string; label: string }>({ label, tabs, current, href }: { label: string; tabs: T[]; current: string; href: (t: T) => string }) {
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-1 border-b border-line-2 pb-1.5">
      {tabs.map((t) => (
        <Link
          key={t.id}
          href={href(t)}
          aria-current={t.id === current ? "page" : undefined}
          className={`press ease-move inline-flex h-7 shrink-0 items-center rounded-sm px-2.5 text-md ${t.id === current ? "bg-accent-soft font-medium text-accent-ink" : "text-ink-2 hover:bg-hover"}`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
