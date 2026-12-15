"use client";
import { useRouter } from "next/navigation";

export type QuickGroup = { key: string; label: string; current: string; options: { value: string; label: string; count?: number; href: string }[] };

/** All quick filters in one row, each a dropdown (Puja, 15-Dec-26); a choice opens the list with that filter, the others kept. */
export function QuickSelects({ groups }: { groups: QuickGroup[] }) {
  const router = useRouter();
  return (
    <div className="flex flex-wrap items-end gap-2">
      {groups.map((g) => (
        <label key={g.key} className="grid min-w-36 gap-0.5 text-xs text-ink-2">
          <span>{g.label}</span>
          <select
            className={`h-8 rounded-sm border px-2 text-sm ${g.current !== g.options[0]?.value ? "border-accent bg-accent-soft text-accent-ink" : "bg-surface text-ink"}`}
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
