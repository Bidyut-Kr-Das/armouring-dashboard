"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { FLOW_VIEWS, VIEW_COOKIE, type FlowView } from "@/components/flow/views";

/** The view switch at the top of the Business Flow pages. Phase A only remembers the choice; the views come later. */
export function ViewSwitch({ view }: { view: FlowView }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <label className="inline-flex items-center gap-1.5 text-caption text-ink-2" title="How much the pages show. Each view's own layout comes in a later step.">
      View
      <select
        value={view}
        disabled={pending}
        aria-busy={pending || undefined}
        onChange={(e) => {
          const v = e.target.value;
          // Set here, not by a server action: a view-only reader may change how a page looks (proxy.ts refuses their posts).
          document.cookie = `${VIEW_COOKIE}=${encodeURIComponent(v)}; path=/flow; max-age=${365 * 86_400}; samesite=lax`;
          start(() => router.refresh());
        }}
        className="h-8 rounded-control border border-line bg-surface px-2 text-label text-ink"
      >
        {FLOW_VIEWS.map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
      </select>
    </label>
  );
}
