import { AlertTriangle } from "lucide-react";
import { Badge, ToggleBadge } from "@/components/ui/badge";
import Link from "next/link";
import type { ReactNode } from "react";
import { pageClass, PageHeader } from "@/components/ui/page-header";

/** A Business Flow page: the page header, then its blocks. */
export function FlowPage({ title, subtitle, updated, back, actions, children }: { title: string; subtitle?: ReactNode; updated?: ReactNode; back?: { href: string; label: string }; actions?: ReactNode; children: ReactNode }) {
  return (
    <main className={pageClass}>
      <PageHeader title={title} subtitle={subtitle} updated={updated} back={back} actions={actions} />
      {children}
    </main>
  );
}

/**
 * A row of filter badges (period, grouping, person): plain links, so it works without JavaScript. A choice that counts 0 is left
 * out unless it is the chosen one, and a row with nothing left to choose is not drawn (user, 25-Dec-26).
 */
export function LinkSwitch({ label, options, current }: { label: string; options: { value: string; label: string; href: string; count?: number }[]; current: string }) {
  const shown = options.filter((o) => o.count !== 0 || o.value === current);
  if (shown.length < 2) return null;
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-xs font-medium text-ink-2">{label}</span>
      {shown.map((o) => <ToggleBadge key={o.value} on={o.value === current} href={o.href} count={o.count}>{o.label}</ToggleBadge>)}
    </nav>
  );
}

/** A red-flag count: word and icon, never colour alone. Zero reads as plain "None". */
export function RedCount({ n, word = "red" }: { n: number; word?: string }) {
  if (!n) return <span className="text-caption text-ink-2">No {word}</span>;
  return (
    <Badge tone="critical">
      <AlertTriangle className="size-3" aria-hidden />
      {n.toLocaleString("en-IN")} {word}
    </Badge>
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
