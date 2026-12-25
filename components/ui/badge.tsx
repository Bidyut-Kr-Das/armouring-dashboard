import type { ReactNode } from "react";
import type { Tone } from "@/lib/tables/shared";

const TONES: Record<Tone, string> = {
  critical: "bg-bad-soft text-bad",
  warning: "bg-warn-soft text-warn",
  good: "bg-good-soft text-good",
  accent: "bg-accent-soft text-accent-ink",
  neutral: "bg-hover text-ink-2",
  mint: "bg-mint-surface text-mint-ink",
  butter: "bg-butter-surface text-butter-ink",
  apricot: "bg-apricot-surface text-apricot-ink",
  rose: "bg-rose-surface text-rose-ink",
};

/** The app's one badge (hard rule, user 25-Dec-26): a status word on its soft tone, the same in a table cell and on a page. `wrap`: long text may break. */
export function Badge({ tone, children, wrap = false, title }: { tone: Tone; children: ReactNode; wrap?: boolean; title?: string }) {
  return <span title={title} className={`inline-flex items-center gap-1 ${wrap ? "" : "whitespace-nowrap "}rounded-full px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>{children}</span>;
}
