"use client";

import { useState, useSyncExternalStore } from "react";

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

/** Opens the browser's install window, or says where it is. Not shown inside the installed app. */
export function InstallApp({ className }: { className: string }) {
  const installed = useSyncExternalStore(subscribe, () => matchMedia(APP).matches, () => false);
  const [steps, setSteps] = useState("");
  if (installed) return null;
  const install = () => {
    const ready = window.installPrompt;
    window.installPrompt = undefined; // it opens only once
    if (ready) void ready.prompt();
    else setSteps(installSteps(navigator.userAgent, navigator.maxTouchPoints));
  };
  return (
    <>
      <button type="button" onClick={install} className={className}>
        Install app
      </button>
      {steps && (
        <p role="status" className="px-2 py-1 text-caption text-ink-2">
          {steps}
        </p>
      )}
    </>
  );
}
