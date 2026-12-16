"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";

// Light unless the reader chose dark (user, 16-Dec-26). As the sidebar's state: on <html data-theme>, set before paint by the root
// layout's script, and in localStorage. The colours are in app/dark.css.
const subscribe = (fn: () => void) => {
  const o = new MutationObserver(fn);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => o.disconnect();
};
const isDark = () => document.documentElement.dataset.theme === "dark";

function setDark(dark: boolean) {
  const apply = () => {
    if (dark) document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
  };
  try {
    localStorage.setItem("theme", dark ? "dark" : "light");
  } catch {}
  // The whole page cross-fades at once; without support, or with reduced motion, it just changes.
  if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(apply);
  else apply();
}

/** The dark mode button in the top bar: a moon in light mode, a sun in dark. */
export function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, isDark, () => false);
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  const Icon = dark ? Sun : Moon;
  return (
    <button type="button" onClick={() => setDark(!dark)} aria-label={label} title={label}
      className="press ease-move ml-2 inline-flex size-9 shrink-0 items-center justify-center rounded-full text-white/80 hover:bg-white/15 hover:text-white focus-visible:outline-white">
      <Icon className="size-4.5" aria-hidden />
    </button>
  );
}
