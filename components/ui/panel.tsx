import type { ReactNode } from "react";
import type { AsOf as AsOfValue } from "@/lib/dashboard/data";
import { dateTime } from "@/lib/format";
import { InfoTip } from "./info-tip";

/**
 * One dashboard block: its title, the explanation behind an info icon, its own "data as of" time (md §4, §7.4), then its
 * content. No box of its own: a table inside is the only card (user, 10-Dec-26).
 */
export function Panel({
  id,
  title,
  subtitle,
  asOf,
  aside,
  children,
  className = "",
}: {
  id?: string;
  title: string;
  subtitle?: ReactNode;
  asOf?: AsOfValue;
  /** Controls that act on the block, at the right of its title. */
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} aria-labelledby={id && `${id}-title`} className={`@container scroll-mt-28 ${className}`}>
      <header className="mb-2 flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1">
        <h2 id={id && `${id}-title`} className="text-md font-semibold">
          {title}
        </h2>
        {subtitle && <InfoTip label={title}>{subtitle}</InfoTip>}
        {asOf && (
          <span className="ml-auto">
            <AsOf asOf={asOf} />
          </span>
        )}
        {aside && <div className={`${asOf ? "" : "ml-auto "}flex items-center gap-2`}>{aside}</div>}
      </header>
      {children}
    </section>
  );
}

/** "Data as of": stale data says so in words, not only in red. */
export function AsOf({ asOf }: { asOf: AsOfValue }) {
  if (!asOf.at) return <span className="text-caption text-ink-3">Not loaded yet</span>;
  return (
    <span className={`num text-caption ${asOf.stale ? "text-critical" : "text-ink-3"}`} title={asOf.stale ? `Older than ${asOf.staleHours} hours` : undefined}>
      {asOf.stale ? "Out of date: " : "Updated "}
      {dateTime(asOf.at)}
    </span>
  );
}
