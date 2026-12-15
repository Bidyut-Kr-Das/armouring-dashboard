"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { reloadGtpReal } from "./actions";

/** The page's "Reload Real GTPs" button (edit.gtp right): the GTP sheet's Drive files, now; the result beside it. */
export function ReloadRealGtps() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <span className="flex items-center gap-2">
      {msg && (
        <span role={msg.ok ? "status" : "alert"} className={`max-w-md text-label ${msg.ok ? "text-ink-2" : "text-critical"}`}>
          {msg.text}
        </span>
      )}
      <Button
        loading={pending}
        onClick={() =>
          start(async () => {
            const error = await reloadGtpReal().catch(() => "Could not reload. Try again.");
            setMsg(error ? { ok: false, text: error } : { ok: true, text: "Real GTPs reloaded from the GTP sheet." });
            if (!error) router.refresh();
          })
        }
      >
        {pending ? "Reloading…" : "Reload Real GTPs"}
      </Button>
    </span>
  );
}
