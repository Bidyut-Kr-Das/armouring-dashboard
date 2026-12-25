"use client";

import { useLinkStatus } from "next/link";

/** Inside a `relative` Link: a tint while the page it opens is on its way, so a click never looks dead. A quick page shows nothing. */
export function LinkPending() {
  const { pending } = useLinkStatus();
  return <span aria-hidden style={{ borderRadius: "inherit" }} className={`pointer-events-none absolute inset-0 bg-current transition-opacity duration-300 ${pending ? "opacity-20 delay-100" : "opacity-0"}`} />;
}
