"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useLayoutEffect, useRef, type MouseEvent, type ReactNode } from "react";
import {
  BriefcaseBusiness, Building2, Calculator, Car, ChartNoAxesCombined, ChevronDown, ClipboardCheck, Eye, Factory, FileSearch, FileSignature, Inbox, Megaphone, PhoneCall,
  Scale, Settings, ShoppingCart, Truck, UserCheck, Users, type LucideIcon,
} from "lucide-react";
import { pageKeyOf, type Grants } from "@/lib/access/pages";
import { lastAccount, mayOpen } from "./may-open";
import { ThemeToggle } from "./theme-toggle";
import { BRAND } from "@/components/flow/theme";
import { InstallApp } from "@/components/install-app";
import { LinkPending } from "@/components/ui/link-pending";
import { Popover } from "@/components/ui/popover";
import { locate, NAV, pathOf, samePageOn, sideTabOf, stageHref, subHref, visibleSideTabs, visibleStages, type StageKey } from "@/lib/nav";
import { PLANTS, type PlantId } from "@/lib/plants";

const ICONS: Record<StageKey, LucideIcon> = {
  marketing: Megaphone, purchase: ShoppingCart, enquiry: Inbox, quotation: Calculator, contract: FileSignature, mc: ClipboardCheck, production: Factory,
  inspection: PhoneCall, nomination: UserCheck, report: FileSearch, dispatch: Truck, sales: ChartNoAxesCombined,
  hr: Users, legal: Scale, management: BriefcaseBusiness, asset: Car, settings: Settings,
};
const closeMenu = (e: MouseEvent<HTMLElement>) => e.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();

/**
 * The top bar (user, 24-Dec-26): the logo, the department switcher and the pages of the department shown. The switcher opens a
 * panel with every department (level 1, the Business Flow) in its own colours, and the Company pages that belong to none. The
 * bar wears the shown department's colours (app/departments.css). A page's own sub-pages are the sidebar, deeper ones the
 * page's tab row (sidebar.tsx).
 */
export function StageTabs({ plant, query = "", account, pages: given }: { plant: PlantId; query?: string; account?: ReactNode; /** The reader's pages; null = all (developer). */ pages?: Grants | null }) {
  const pathname = usePathname();
  const { may, pages } = mayOpen(given);
  const viewOnly = pages?.[pageKeyOf(pathname) ?? ""] === "read";
  const { stage, sub } = locate(plant, pathname);
  const side = sideTabOf(plant, pathname);
  const departments = visibleStages(plant, may);
  const company = visibleSideTabs(may);
  const shown = departments.find((s) => s.key === stage?.key);
  const menu = useId();
  const here = useRef<HTMLAnchorElement>(null);

  // The department is on <html>, so the page, its menus and its dialogs all wear it. Layout effect: Next keeps the last pages
  // hidden in the document (Activity), and only the page shown may set it. The script below sets it before the first paint.
  const dept = stage?.key ?? "company";
  useLayoutEffect(() => {
    document.documentElement.dataset.dept = dept;
    return () => {
      delete document.documentElement.dataset.dept;
    };
  }, [dept]);
  // A narrow screen scrolls the pages sideways: keep the one shown in sight.
  useLayoutEffect(() => {
    const tab = here.current;
    const row = tab?.parentElement;
    if (tab && row) row.scrollLeft = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
  }, [pathname]);

  // The chosen card version stays chosen when moving to the Cards tab.
  const href = (path: string) => (path.endsWith("/cards/production") ? `${path}${query}` : path);
  const Icon = shown ? ICONS[shown.key] : Building2;
  return (
    <div className="bg-accent text-on-accent">
      <script
        type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: `document.documentElement.dataset.dept="${dept}"` }}
      />
      <div className="flex h-(--topbar-h) items-center gap-3 px-3 max-md:flex-wrap max-md:content-center max-md:gap-y-0">
        <Link href="/" aria-label="Home" className="flex shrink-0 items-center focus-visible:outline-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={BRAND.logo} alt="Laser Power & Infra" width={28} height={28} className="size-7 rounded-sm bg-white object-contain p-0.5" />
        </Link>
        <button
          type="button"
          popoverTarget={menu}
          title="Change department"
          className="press inline-flex h-7 shrink-0 items-center gap-1.5 rounded-sm bg-white pr-1.5 pl-2 text-md font-semibold text-mark-ink [view-transition-name:department] hover:bg-white/90 focus-visible:outline-white"
        >
          <Icon className="size-3.5" aria-hidden />
          {shown?.label ?? side?.label ?? "Departments"}
          <ChevronDown className="size-3.5 opacity-60" aria-hidden />
        </button>
        <Popover id={menu} className="w-[calc(100vw-1rem)]! p-2!">
          <nav aria-label="Departments" className="grid grid-cols-2 gap-1 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {departments.map((s) => {
              const Tile = ICONS[s.key];
              return (
                <Link
                  key={s.key}
                  href={href(stageHref(plant, s))}
                  transitionTypes={NAV}
                  data-dept={s.key}
                  aria-current={s.key === stage?.key ? "true" : undefined}
                  onClick={closeMenu}
                  className="press ease-move flex items-center gap-3 rounded-sm p-2 hover:bg-accent-soft aria-[current]:bg-accent-soft"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-accent text-white">
                    <Tile className="size-4.5" aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-label font-semibold text-ink">{s.label}</span>
                    <span className="block truncate text-xs text-ink-2 max-md:hidden">{s.subs.map((t) => t.label).join(", ")}</span>
                  </span>
                </Link>
              );
            })}
          </nav>
          {company.length > 0 && (
            <nav aria-label="Company" className="mt-2 flex flex-wrap items-center gap-1 border-t pt-2">
              {company.map((t) => (
                <Link
                  key={t.path}
                  href={subHref(plant, t)}
                  transitionTypes={NAV}
                  aria-current={side === t ? "true" : undefined}
                  onClick={closeMenu}
                  className="press ease-move inline-flex h-7 items-center rounded-sm px-2.5 text-md text-ink-2 hover:bg-hover hover:text-ink aria-[current]:bg-accent-soft aria-[current]:font-medium aria-[current]:text-accent-ink"
                >
                  {t.label}
                </Link>
              ))}
            </nav>
          )}
        </Popover>
        <nav aria-label="Department pages" className="no-scrollbar relative flex min-w-0 flex-1 self-stretch overflow-x-auto max-md:order-last max-md:h-9 max-md:flex-none max-md:basis-full">
          {shown?.subs.map((t) => {
            const on = t.path === sub?.path;
            return (
              <Link
                key={t.path}
                ref={on ? here : undefined}
                href={href(pathOf(plant, t))}
                transitionTypes={NAV}
                aria-current={on ? "page" : undefined}
                className={`ease-move relative flex shrink-0 items-center px-2.5 text-md font-medium focus-visible:-outline-offset-3 focus-visible:outline-white ${on ? "text-white" : "text-white/95 hover:bg-black/12 hover:text-white"}`}
              >
                {t.label}
                {on && <span aria-hidden className="absolute inset-x-2.5 bottom-0 h-0.75 rounded-t-sm bg-mark [view-transition-name:page-marker]" />}
                <LinkPending />
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {stage?.key === "production" && (
            // Production's plants: the same page on the other plant (the two plants' data never mix).
            <div role="group" aria-label="Plant" className="flex rounded-sm bg-black/20 p-0.5">
              {Object.values(PLANTS).map((p) => (
                <Link
                  key={p.id}
                  href={p.id === plant ? pathname : samePageOn(p.id, plant, pathname)}
                  transitionTypes={NAV}
                  aria-current={p.id === plant ? "true" : undefined}
                  title={p.name}
                  className={`press flex h-6 items-center rounded-sm px-2 text-xs font-medium focus-visible:outline-white ${p.id === plant ? "bg-white text-mark-ink" : "text-white hover:bg-white/15"}`}
                >
                  <span className="max-md:hidden">{p.name}</span>
                  <span aria-hidden className="md:hidden">{p.name[0]}</span>
                </Link>
              ))}
            </div>
          )}
          {viewOnly && (
            <span title="You can open this page but not change anything on it" className="inline-flex h-6 shrink-0 items-center gap-1 rounded-sm bg-black/20 px-2 text-caption text-white">
              <Eye className="size-3.5" aria-hidden />
              <span className="max-md:hidden">View only</span>
            </span>
          )}
          <InstallApp short className="press ease-move inline-flex h-7 shrink-0 items-center gap-1.5 rounded-sm bg-mark px-2.5 text-md font-semibold text-mark-ink hover:bg-white focus-visible:outline-white" />
          <ThemeToggle />
          {/* A light-surface button: it needs ink, not the bar's white. */}
          <span className="flex shrink-0 text-ink">{lastAccount(account) ?? <span className="size-9 animate-pulse rounded-full bg-white/20 motion-reduce:animate-none" />}</span>
        </div>
      </div>
    </div>
  );
}
