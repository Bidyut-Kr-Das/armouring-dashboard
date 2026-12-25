import { Circle, CircleCheck } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { Tone } from "@/lib/tables/shared";
import { LinkPending } from "./link-pending";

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

/**
 * A badge that is switched on and off: one choice of a filter row (user, 25-Dec-26). On reads without its colour: a filled tick in
 * place of the empty circle, a ring and bold text. `href`: the choice is a page address; `onClick`: it is kept on the page.
 */
export function ToggleBadge({ on, href, onClick, count, disabled, children }: { on: boolean; href?: string; onClick?: () => void; count?: number; disabled?: boolean; children: ReactNode }) {
  const look = `press ease-move relative inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full pr-2.5 pl-1.5 text-xs disabled:opacity-50 ${on ? `font-semibold ring-2 ring-accent ring-inset ${TONES.accent}` : `font-medium hover:text-ink ${TONES.neutral}`}`;
  const inner = (
    <>
      {on ? <CircleCheck className="size-4 fill-accent text-on-accent" aria-hidden /> : <Circle className="size-3.5 text-ink-3" aria-hidden />}
      {children}
      {count !== undefined && <span className="num font-semibold">{count.toLocaleString("en-IN")}</span>}
    </>
  );
  return href !== undefined ? <Link href={href} aria-current={on ? "true" : undefined} className={look}>{inner}<LinkPending /></Link> : <button type="button" aria-pressed={on} disabled={disabled} onClick={onClick} className={look}>{inner}</button>;
}
