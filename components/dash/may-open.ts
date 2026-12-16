"use client";

import type { Grants } from "@/lib/access/pages";
import type { MayOpen } from "@/lib/nav";

// The reader's pages for the nav (lib/access/pages.ts): null = every page (a developer). The loading skeleton has no
// session, so it uses the last pages a real render gave, and the bar does not flash empty between pages.
let last: Grants | null | undefined;
export function mayOpen(pages: Grants | null | undefined): { may: MayOpen; pages: Grants | null | undefined } {
  if (pages !== undefined) last = pages;
  const p = pages === undefined ? last : pages;
  return { pages: p, may: (k) => p === null || !!p?.[k] };
}
