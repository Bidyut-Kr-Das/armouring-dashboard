"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";

/** Refresh reads the sheet again (view only: nothing is written); the status line sits beside it as in the app. */
export function Refresh({ state, err }: { state: string; err: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <div>
      <button type="button" className="btn" onClick={() => start(() => router.refresh())}>Refresh</button>{" "}
      <span className={busy || !err ? "state" : "state err"}>{busy ? "Loading the sheet…" : state}</span>
    </div>
  );
}
