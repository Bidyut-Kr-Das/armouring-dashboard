"use client";

import { Info } from "lucide-react";
import type { ReactNode } from "react";
import { Popover } from "@/components/table/ui";

/**
 * The explanation behind a title, one tap away (user, 10-Dec-26: titles stay, explanations move into an info icon).
 * Anchored to the icon and grows out of it, as every popover (app/v3.css, pop-in).
 */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Popover
      label={`About ${label}`}
      trigger={{
        content: <Info className="size-4" aria-hidden />,
        className: "press inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-ink-3 hover:bg-hover hover:text-ink-2 aria-expanded:bg-accent-soft aria-expanded:text-accent-ink",
      }}
      className="max-w-sm"
    >
      <div className="text-md leading-relaxed text-ink-2">{children}</div>
    </Popover>
  );
}
