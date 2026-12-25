import { AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { FLOW_SOURCES, FLOW_STALE_MS, type FlowSource, type SyncStatus } from "@/lib/flow/types";
import { dateTime, int } from "@/lib/format";

type State = { tone: "good" | "critical"; word: string };

/** Server components only, at request time (after connection()): compares against the current time. */
function stateOf(s: SyncStatus | undefined): State {
  const now = Date.now();
  if (!s?.finishedAt) return { tone: "critical", word: "Never synced" };
  if (s.problem) return { tone: "critical", word: `Problem: ${s.problem}` };
  if (now - Date.parse(s.finishedAt) > FLOW_STALE_MS) return { tone: "critical", word: "Older than 1 hour" };
  return { tone: "good", word: "Up to date" };
}

type Labels = Partial<Record<FlowSource, string>>;
const rowsOf = (sources: FlowSource[], statuses: SyncStatus[], labels: Labels) =>
  sources.map((source) => {
    const s = statuses.find((x) => x.source === source);
    return { source, label: labels[source] ?? FLOW_SOURCES[source], s, state: stateOf(s) };
  });

/**
 * A page header's data time and source list (user, 10-Dec-26: one short muted "Updated" line). `updated`: the oldest
 * source's last sync, then a red badge for a source out of date (its reason is in the info tip). `sources`: each source's last sync, for the info tip.
 * Call only at request time (after connection()).
 */
export function syncHeader(sources: FlowSource[], statuses: SyncStatus[], labels: Labels = {}) {
  const rows = rowsOf(sources, statuses, labels);
  const times = rows.flatMap((r) => (r.s?.finishedAt ? [Date.parse(r.s.finishedAt)] : []));
  const bad = rows.filter((r) => r.state.tone === "critical");
  return {
    updated: (
      <>
        {times.length ? dateTime(new Date(Math.min(...times))) : "–"}
        {bad.length > 0 && (
          <span className="ml-2">
            <Badge tone="critical" wrap>
              <AlertTriangle className="size-3" aria-hidden />
              {bad.length > 1 ? `${bad.length} of ${rows.length} sources out of date` : bad[0].s?.finishedAt ? `${bad[0].label} not updated since ${dateTime(new Date(bad[0].s.finishedAt))}` : `${bad[0].label} never updated`}
            </Badge>
          </span>
        )}
      </>
    ),
    sources: (
      <ul className="mt-2 space-y-0.5">
        {rows.map(({ source, label, s, state }) => (
          <li key={source} className={state.tone === "critical" ? "text-critical" : undefined}>
            {label}
            {s?.finishedAt && <span className="num"> · {dateTime(new Date(s.finishedAt))}</span>}
            {s?.finishedAt && !s.problem && <span className="num"> · {int(s.rows)} rows</span>}
            {state.tone === "critical" && <span className="font-medium"> · {state.word}</span>}
          </li>
        ))}
      </ul>
    ),
  };
}
