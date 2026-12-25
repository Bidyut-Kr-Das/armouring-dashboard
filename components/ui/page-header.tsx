import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import { InfoTip } from "./info-tip";

/** The frame of every page (hard rule, user 25-Dec-26): narrow gaps, nothing kept free under the table. */
export const pageClass = "w-full flex-1 space-y-3 px-4 py-3 sm:px-6";

/**
 * The top of a page, on one line: back link, title, the explanation behind an info icon, "Updated …", and the page's few actions
 * on the right (hard rule, user 25-Dec-26: the table gets the screen).
 */
export function PageHeader({ title, subtitle, updated, back, actions }: { title: string; subtitle?: ReactNode; updated?: ReactNode; back?: { href: string; label: string }; actions?: ReactNode }) {
  return (
    <div className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1">
      {back && (
        <Link href={back.href} className="press -ml-1 inline-flex h-7 items-center gap-0.5 rounded-sm pr-1 text-md text-ink-2 hover:text-ink">
          <ChevronLeft className="size-4" aria-hidden />
          {back.label}
        </Link>
      )}
      <h1 className="text-title">{title}</h1>
      {subtitle && <InfoTip label={title}>{subtitle}</InfoTip>}
      {updated && <p className="num text-xs text-ink-3">Updated {updated}</p>}
      {actions && <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
