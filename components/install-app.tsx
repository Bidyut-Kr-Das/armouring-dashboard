"use client";

import { Download } from "lucide-react";
import { useId, useState, useSyncExternalStore, type MouseEvent } from "react";
import { Popover } from "@/components/ui/popover";

// "Install app" (user, 25-Dec-26): the site as an app of its own (public/brand/app.webmanifest). Chrome and Edge hand over their install
// window once per page load, often before React runs, so the root layout's script keeps it in window.installPrompt.
declare global {
  interface Window {
    installPrompt?: Event & { prompt: () => Promise<unknown> };
  }
}

const APP = "(display-mode: standalone)";
const subscribe = (fn: () => void) => {
  const m = matchMedia(APP);
  m.addEventListener("change", fn);
  return () => m.removeEventListener("change", fn);
};

/** Where the browser keeps its own install command, when it gives a page no way to open it. */
export function installSteps(ua: string, touchPoints = 0) {
  // An iPad says it is a Mac; no Mac has a touch screen.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return "Tap the browser's Share button, then Add to Home Screen.";
  if (/Android/.test(ua)) return "Open the browser's menu, then Install app or Add to Home screen.";
  if (/Firefox/.test(ua)) return "Firefox cannot install apps. Open this page in Chrome or Edge and press Install app there.";
  if (/Macintosh/.test(ua) && !/Chrome|Edg/.test(ua)) return "In Safari's menu bar: File, then Add to Dock.";
  return "Press the install icon at the right end of the address bar. No icon there: the app is already installed, open it from your apps.";
}

/** Opens the browser's install window, or says under the button where it is. Not shown inside the installed app. */
export function InstallApp({ className, short = false }: { className: string; /** Phones show the icon alone. */ short?: boolean }) {
  const installed = useSyncExternalStore(subscribe, () => matchMedia(APP).matches, () => false);
  const [steps, setSteps] = useState("");
  const id = useId();
  if (installed) return null;
  const install = (e: MouseEvent) => {
    const ready = window.installPrompt;
    window.installPrompt = undefined; // it opens only once
    if (!ready) return setSteps(installSteps(navigator.userAgent, navigator.maxTouchPoints));
    e.preventDefault(); // no steps: the browser's own window opens
    void ready.prompt();
  };
  return (
    <>
      <button type="button" popoverTarget={id} onClick={install} aria-label="Install app" title="Install app" className={className}>
        <Download className="size-4 shrink-0" aria-hidden />
        <span className={short ? "max-md:hidden" : undefined}>Install app</span>
      </button>
      <Popover id={id}>
        <p role="status" className="p-1.5 text-label text-ink">{steps}</p>
      </Popover>
    </>
  );
}
