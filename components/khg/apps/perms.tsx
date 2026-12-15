"use client";

// Which controls of a Cable mfg unit new app are live for this reader (lib/khg/guard.ts permsOf). The app's index.tsx
// sets it on the server; the server checks again on every action, so this only decides what is shown switched on.
import { createContext, useContext, type ReactNode } from "react";

export type KhgPerms = { signedIn: boolean; write: boolean; md: boolean; configured: boolean };
const NONE: KhgPerms = { signedIn: false, write: false, md: false, configured: false };
const Ctx = createContext<KhgPerms>(NONE);

export function KhgPermsProvider({ value, children }: { value: KhgPerms; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
/** The reader's rights in this app. */
export const useKhgPerms = () => useContext(Ctx);

/** The tooltip of a control that is switched off, or undefined when it is live. `md`: an MD-only control. */
export function offTitle(p: KhgPerms, md = false): string | undefined {
  if (!p.configured) return "Not configured";
  if (md ? p.md : p.write) return undefined;
  return md ? "Only the MD (Deepak ji) can do this" : "View only: your login cannot change this";
}
