"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { keyStep, scrollStep } from "@/lib/khg/apps/shed-layout-discussion";

/**
 * The layout options strip of the source: Previous / Next buttons and the swipeable row of option cards (the cards
 * come ready from the server). A button, or the left / right arrow key on the focused strip, moves one card.
 */
export function OptionsStrip({ prev, next, children }: { prev: string; next: string; children: ReactNode }) {
  const strip = useRef<HTMLDivElement>(null);
  const step = (dir: 1 | -1) => {
    const o = strip.current;
    const card = o?.querySelector(".opt");
    if (!o || !card) return;
    o.scrollBy({ left: scrollStep(card.getBoundingClientRect().width, dir), behavior: "smooth" });
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const dir = keyStep(e.key);
    if (dir) step(dir);
  };
  return (
    <>
      <div className="btns">
        <button type="button" onClick={() => step(-1)}>{prev}</button>
        <button type="button" onClick={() => step(1)}>{next}</button>
      </div>
      <div className="opts" ref={strip} tabIndex={0} onKeyDown={onKey}>
        {children}
      </div>
    </>
  );
}
