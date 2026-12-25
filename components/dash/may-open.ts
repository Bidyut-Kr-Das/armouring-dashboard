"use client";

import type { Grants } from "@/lib/access/pages";
import type { ReactNode } from "react";
import type { MayOpen } from "@/lib/nav";

// The reader's pages for the nav (lib/access/pages.ts): null = every page (a developer). The loading skeleton has no
// session, so it uses the last pages a real render gave, and the bar does not flash empty between pages.
let last: Grants | null | undefined;
export function mayOpen(pages: Grants | null | undefined): { may: MayOpen; pages: Grants | null | undefined } {
  if (pages !== undefined) last = pages;
  const p = pages === undefined ? last : pages;
  return { pages: p, may: (k) => p === null || !!p?.[k] };
}

// The same for the account button: the loading bar shows the one last drawn, not a grey block that turns back into it on every
// switch. Browser only: on the server this module is shared by all readers.
let button: ReactNode;
export function lastAccount(account: ReactNode): ReactNode {
  if (typeof window === "undefined") return account;
  if (account) button = account;
  return button;
}
