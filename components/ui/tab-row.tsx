"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { NAV } from "@/lib/nav";
import { LinkPending } from "./link-pending";

export type Tab = { id: string; label: string; href: string; count?: number; /** Waiting work: red. */ badge?: number };

/**
 * Tabs as pills (user, 25-Dec-26): the chosen one is solid, and the pill glides to a tab the moment it is clicked, before its page
 * is there. Plain links, so it works without JavaScript. "Label (12)" shows its number lighter. A phone scrolls the row sideways.
 */
export function TabRow({ label, tabs, current }: { label: string; tabs: Tab[]; current: string }) {
  const [going, setGoing] = useState<{ from: string; to: string } | null>(null);
  if (going && going.from !== current) setGoing(null); // arrived
  const shown = going?.from === current ? going.to : current;

  const row = useRef<HTMLElement>(null);
  const [at, setAt] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const nav = row.current;
    const tab = nav?.querySelector<HTMLElement>("[data-on]");
    if (!nav || !tab) return;
    const measure = () => setAt({ left: tab.offsetLeft, top: tab.offsetTop, width: tab.offsetWidth, height: tab.offsetHeight });
    measure();
    nav.scrollLeft = tab.offsetLeft - (nav.clientWidth - tab.offsetWidth) / 2;
    const observer = new ResizeObserver(measure); // the window, or the fonts arriving
    observer.observe(nav);
    observer.observe(tab);
    return () => observer.disconnect();
  }, [shown]);

  return (
    <nav ref={row} aria-label={label} data-tabs className="no-scrollbar relative isolate flex items-center gap-1 max-sm:overflow-x-auto sm:flex-wrap">
      {at && <span aria-hidden data-thumb style={at} className="absolute -z-10 rounded-full bg-accent transition-[left,top,width] duration-(--dur-dialog) ease-out motion-reduce:transition-none" />}
      {tabs.map((t) => {
        const [, text, n] = /^(.*) \(([\d,]+)\)$/.exec(t.label) ?? [null, t.label, t.count?.toLocaleString("en-IN")];
        const on = t.id === shown;
        return (
          <Link
            key={t.id}
            href={t.href}
            transitionTypes={NAV}
            aria-current={t.id === current ? "page" : undefined}
            data-on={on || undefined}
            onClick={(e) => !(e.ctrlKey || e.metaKey || e.shiftKey) && setGoing({ from: current, to: t.id })}
            // Its own fill until the pill is measured: the page as the server sends it.
            className={`press ease-move relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-md font-medium whitespace-nowrap ${on ? `text-on-accent ${at ? "" : "bg-accent"}` : "text-ink-2 hover:text-ink"}`}
          >
            {text}
            {t.badge ? <span className="num inline-flex min-w-5 items-center justify-center rounded-full bg-bad px-1.5 text-3xs font-semibold text-white">{t.badge}</span> : n && <span className="num text-xs opacity-70">{n}</span>}
            <LinkPending />
          </Link>
        );
      })}
    </nav>
  );
}
