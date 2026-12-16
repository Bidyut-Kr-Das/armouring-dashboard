"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Eye } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { pageKeyOf, type Grants } from "@/lib/access/pages";
import { mayOpen } from "./may-open";
import { ThemeToggle } from "./theme-toggle";
import { BRAND } from "@/components/flow/theme";
import { locate, sideTabOf, stageHref, subHref, visibleSideTabs, visibleStages } from "@/lib/nav";
import type { PlantId } from "@/lib/plants";

// The blue top bar (tender executive dashboard v3 shell): logo, the 8 stages (level 1, the Business Flow). The marker slides
// between stages on a spring. Level 2 is the sidebar, level 3 the page's tab row (sidebar.tsx).
// Critically damped (Apple: damping 1.0, response ~0.4): a tap carries no momentum, so the marker settles without overshoot.
const SLIDE = { type: "spring", bounce: 0, duration: 0.4 } as const;
const STAGE = "press ease-move relative flex h-12 shrink-0 items-center px-3 text-md";

/** The stages. Production's plant is picked in the sidebar (sidebar.tsx PlantSwitch): the two plants' data never mix. */
export function StageTabs({ plant, query = "", account, pages: given }: { plant: PlantId; query?: string; account: ReactNode; /** The reader's pages; null = all (developer). */ pages?: Grants | null }) {
  const pathname = usePathname();
  const { may, pages } = mayOpen(given);
  const viewOnly = pages?.[pageKeyOf(pathname) ?? ""] === "read";
  const reduceMotion = useReducedMotion();
  const { stage } = locate(plant, pathname);
  const side = sideTabOf(plant, pathname);
  // The chosen card version stays chosen when moving to the Cards tab.
  const href = (path: string) => (path.endsWith("/cards/production") ? `${path}${query}` : path);
  return (
    <div className="bg-accent text-on-accent">
      <div className="flex h-12 items-center gap-1 px-3">
        <Link href="/" aria-label="Home" className="mr-3 flex shrink-0 items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={BRAND.logo} alt="Laser Power & Infra" width={32} height={32} className="size-8 rounded-md bg-white object-contain p-0.5" />
        </Link>
        <nav aria-label="Stages" className="flex min-w-0 flex-1 items-center overflow-x-auto">
          {visibleStages(plant, may).map((s) => {
            const on = s.key === stage?.key;
            return (
              <Link key={s.key} href={href(stageHref(plant, s))} aria-current={on ? "page" : undefined} className={`${STAGE} ${on ? "font-semibold text-white" : "text-white/70 hover:text-white"}`}>
                {s.label}
                {on && <motion.span layoutId="stage-marker" transition={reduceMotion ? { duration: 0 } : SLIDE} className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-white" />}
              </Link>
            );
          })}
          {visibleSideTabs(may).map((t, i) => (
            <Link key={t.path} href={subHref(plant, t)} aria-current={side === t ? "page" : undefined} className={`${STAGE} ${i === 0 ? "ml-auto" : ""} ${side === t ? "font-semibold text-white" : "text-white/70 hover:text-white"}`}>
              {t.label}
            </Link>
          ))}
        </nav>
        {viewOnly && (
          <span title="You can open this page but not change anything on it" className="ml-2 inline-flex h-6 shrink-0 items-center gap-1 rounded-sm bg-white/15 px-2 text-caption text-white">
            <Eye className="size-3.5" aria-hidden />
            View only
          </span>
        )}
        <ThemeToggle />
        {/* A light-surface button: it needs ink, not the bar's white. */}
        <span className="ml-2 shrink-0 text-ink">{account}</span>
      </div>
    </div>
  );
}
