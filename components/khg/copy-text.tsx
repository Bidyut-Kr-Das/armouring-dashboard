"use client";
// Copies a ChatGPT vendor-search prompt for the MD to paste into ChatGPT himself (Developer Guide rule 7). Copies only.
import { useState } from "react";

export function CopyText({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="min-h-9 rounded-lg border border-line bg-surface px-3 text-label font-semibold"
      onClick={() => navigator.clipboard.writeText(text).then(() => (setDone(true), setTimeout(() => setDone(false), 2000)))}
    >
      {done ? "Copied" : "Copy prompt"}
    </button>
  );
}
