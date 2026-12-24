"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The freight auction's live channel (app/api/freight-live): calls `onChange` when anything in the auction changes, and
 * once on each (re)connect for what changed while away. True while connected; the page then polls only slowly, as a
 * backup. When the channel cannot open (local dev, a network that blocks it) the page keeps its usual polling.
 */
export function useLive(onChange: () => void, on = true): boolean {
  const [live, setLive] = useState(false);
  const cb = useRef(onChange);
  useEffect(() => { cb.current = onChange; });
  useEffect(() => {
    if (!on) return;
    let socket: WebSocket | null = null, stop = false, tries = 0;
    let retry: ReturnType<typeof setTimeout> | undefined, soon: ReturnType<typeof setTimeout> | undefined;
    const connect = () => {
      if (stop) return;
      const s = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/freight-live`);
      socket = s;
      s.onopen = () => { tries = 0; setLive(true); };
      s.onmessage = (e) => {
        if (e.data !== "changed" && e.data !== "ready") return;
        clearTimeout(soon);
        soon = setTimeout(() => { if (document.visibilityState === "visible") cb.current(); }, e.data === "ready" ? 0 : 100);
      };
      s.onclose = () => {
        setLive(false);
        if (socket === s) socket = null;
        if (!stop && tries < 8) retry = setTimeout(connect, Math.min(30_000, 1000 * 2 ** tries++)); // after 8 failures: polling only
      };
    };
    const back = () => { if (document.visibilityState === "visible" && !socket && !stop) { tries = 0; clearTimeout(retry); connect(); } };
    connect();
    document.addEventListener("visibilitychange", back);
    return () => { stop = true; clearTimeout(retry); clearTimeout(soon); document.removeEventListener("visibilitychange", back); socket?.close(); };
  }, [on]);
  return live;
}
