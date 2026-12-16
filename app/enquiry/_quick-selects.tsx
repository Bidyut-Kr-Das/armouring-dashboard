"use client";
import { useRouter } from "next/navigation";

export type QuickGroup = { key: string; label: string; current: string; options: { value: string; label: string; count?: number; href: string }[] };

/** Soft colours for the filters not in use, in turn (user, 16-Dec-26: not an all-white page); the one in use stays blue. */
const PASTELS = ["border-apricot-line bg-apricot-surface text-apricot-ink", "border-butter-line bg-butter-surface text-butter-ink", "border-mint-line bg-mint-surface text-mint-ink", "border-rose-line bg-rose-surface text-rose-ink"];
const CHOSEN = "border-accent bg-accent-soft font-semibold text-accent-ink";

/** All quick filters in one row that scrolls sideways (wrapped, they pushed the table off the page: user, 16-Dec-26), each a dropdown (Puja, 15-Dec-26), then From / To of enquiry date and quotation date. */
export function QuickSelects({ groups, path, dates, keep }: { groups: QuickGroup[]; path: string; dates: Record<string, string>; keep: Record<string, string> }) {
  const router = useRouter();
  const setDate = (k: string, v: string) => {
    const q = new URLSearchParams(keep);
    for (const [dk, dv] of Object.entries({ ...dates, [k]: v })) if (dv) q.set(dk, dv);
    const qs = q.toString();
    router.push(qs ? `${path}?${qs}` : path);
  };
  const dateBox = (k: string) => (
    <input type="date" value={dates[k] ?? ""} onChange={(e) => setDate(k, e.target.value)}
      className={`h-8 rounded-sm border px-2 text-sm ${dates[k] ? CHOSEN : groups.length ? PASTELS[2] : "bg-surface text-ink"}`} />
  );
  return (
    <div className="flex items-end gap-2 overflow-x-auto pb-1 *:shrink-0">
      {([["Enquiry date", "eFrom", "eTo"], ["Quotation date", "qFrom", "qTo"]] as const).map(([label, from, to]) => (
        <div key={label} className="grid gap-0.5 text-xs text-ink-2">
          <span>{label} from / to</span>
          <span className="flex items-center gap-1">{dateBox(from)}{dateBox(to)}</span>
        </div>
      ))}
      {groups.map((g, i) => (
        <label key={g.key} className="grid min-w-36 gap-0.5 text-xs text-ink-2">
          <span>{g.label}</span>
          <select
            className={`h-8 rounded-sm border px-2 text-sm ${g.current !== g.options[0]?.value ? CHOSEN : PASTELS[i % PASTELS.length]}`}
            value={g.current}
            onChange={(e) => { const o = g.options.find((x) => x.value === e.target.value); if (o) router.push(o.href); }}
          >
            {g.options.map((o) => (
              <option key={o.value} value={o.value}>{o.label}{o.count != null ? ` (${o.count.toLocaleString("en-IN")})` : ""}</option>
            ))}
          </select>
        </label>
      ))}
    </div>
  );
}
