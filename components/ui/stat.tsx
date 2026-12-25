import { AlertTriangle, ChartNoAxesColumn, CircleCheck, Clock, FileText, IndianRupee, Layers, Mail, Ruler, Truck, Users, UserX, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { createElement, type ComponentProps, type ReactNode } from "react";
import { InfoTip } from "./info-tip";

type StatTone = "critical" | "warning" | "idle";
const TEXT: Record<StatTone, string> = { critical: "text-critical", warning: "text-warning", idle: "text-secondary" };
const CHIP: Record<StatTone, string> = { critical: "bg-bad-soft text-bad", warning: "bg-warn-soft text-warn", idle: "bg-secondary-tint text-secondary" };

// The icon follows the label's words, so the same meaning has the same icon on every page and no page picks one. First match wins.
const ICONS: [RegExp, LucideIcon][] = [
  [/no owner|no one|without an owner/i, UserX],
  [/not approved|approval|to approve|needs action|refund application/i, Clock],
  [/unlinked|leak|\blate|overdue|expired|missed|\bloss|escalate|unmatched|defective|\bshort|\bred\b|flag|complaint|\bover\b|below|different|weaker|incomplete|not connected/i, AlertTriangle],
  [/amount|amt|value|\brs\b|revenue|margin|\bcost|investment|money|\bOS\b|\bpaid|retention|balance|price|received,|\bPV\b/i, IndianRupee],
  [/wait|pending|expiring|closing|to do|\bdays|time|median|within|ahead|\bchase|soon|next|call/i, Clock],
  [/\bkm\b|cable|tonnes|\bsize|qty|weight|ordered/i, Ruler],
  [/buyers|parties|candidates|client|people|allocated/i, Users],
  [/done|complete|delivered|matched|approved|\bwon|enough|selected|accepted|valid|verified|refunded|received|\bL1\b|winner|saved/i, CircleCheck],
  [/mail|message|attachment/i, Mail],
  [/dispatch|truck|load|auction|deliver|transport/i, Truck],
  [/drum|\blot|stage|cores|insulation|setups/i, Layers],
  [/inspect|drawing|certificate|report|quotation|contract|tender|docket|lines|bill|order|enquir|\bBGs?\b|EMD/i, FileText],
];
export const statIcon = (label: string): LucideIcon => ICONS.find(([words]) => words.test(label))?.[1] ?? ChartNoAxesColumn;

/** The row of number cards at the top of a page: one line of small cards, so that the table keeps the screen (hard rule, user 25-Dec-26). */
export function Stats({ children, ...rest }: ComponentProps<"div">) {
  return <div {...rest} className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-2 max-sm:grid-cols-2">{children}</div>;
}

/** One number card, inside <Stats>. `note` is behind the info icon. With `onPick` the card is a button that filters the table (`on`: it is the filter now); with `href` it opens its list. */
export function Stat({ label, value, unit, note, tone, on, onPick, href }: { label: string; value: string; unit?: string; note?: ReactNode; /** idle: a machine with no work has its own colour (md §7.4) */ tone?: StatTone; on?: boolean; onPick?: () => void; href?: string }) {
  const inner = `flex size-full min-w-0 items-center gap-2.5 px-2.5 py-2 text-left ${note ? "pr-8" : ""}`;
  const body = (
    <>
      <span className={`inline-flex size-8 shrink-0 items-center justify-center rounded-sm ${tone ? CHIP[tone] : "bg-accent-soft text-accent-ink"}`}>
        {createElement(statIcon(label), { className: "size-4", "aria-hidden": true })}
      </span>
      <span className="block min-w-0 flex-1">
        <span className="block truncate text-xs text-ink-2" title={label}>{label}</span>
        <span className={`num block text-body font-semibold wrap-break-word ${tone ? TEXT[tone] : ""}`}>
          {value}
          {unit && <span className="ml-1 text-xs font-medium text-ink-2">{unit}</span>}
        </span>
      </span>
    </>
  );
  return (
    <div className={`relative min-w-0 rounded-panel border ${on ? "border-accent bg-accent-soft" : "border-line-2 bg-surface"}`}>
      {onPick ? <button type="button" aria-pressed={on} onClick={onPick} className={`${inner} ${on ? "" : "hover:bg-hover"}`}>{body}</button> : href ? <Link href={href} className={`${inner} hover:bg-hover`}>{body}</Link> : <div className={inner}>{body}</div>}
      {/* Beside the button, not in it: a button cannot hold another one. */}
      {note && <span className="absolute right-1 top-1"><InfoTip label={label}>{note}</InfoTip></span>}
    </div>
  );
}
