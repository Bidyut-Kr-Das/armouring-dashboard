import { ChevronRight, Plus } from "lucide-react";
import type { ReactNode } from "react";

/**
 * A closed row above the table; what it holds (a form, a decision, more figures) opens in place and the table gives up only that
 * height (hard rule, user 25-Dec-26). Native <details>. `badge`: what waits inside, readable while closed.
 * `hint`: one line while closed, in full once open.
 */
export function Accordion({ id, icon, title, hint, badge, open, children }: { id?: string; icon?: ReactNode; title: string; hint?: ReactNode; badge?: ReactNode; open?: boolean; children: ReactNode }) {
  return (
    <details id={id} open={open} className="fold group/acc scroll-mt-28 rounded-panel border border-line-2 bg-surface print:hidden">
      <summary className="flex min-h-9 items-center gap-2 px-3 py-1.5 text-md hover:bg-hover">
        <span className="shrink-0 text-accent-ink">{icon ?? <Plus className="size-4" aria-hidden />}</span>
        <span className="shrink-0 font-medium max-sm:shrink">{title}</span>
        {badge}
        {hint && <span className="min-w-0 truncate text-ink-3 group-open/acc:whitespace-normal max-sm:hidden max-sm:group-open/acc:block">{hint}</span>}
        <ChevronRight className="chev ml-auto size-4 shrink-0 text-ink-3" aria-hidden />
      </summary>
      <div className="border-t border-line-2 p-3">{children}</div>
    </details>
  );
}
