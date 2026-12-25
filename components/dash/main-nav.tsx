import { Suspense } from "react";
import { auth } from "@/auth";
import { ReadSelection } from "@/components/read-selection";
import { isDeveloper } from "@/lib/access/pages";
import { isMd } from "@/lib/khg/md";
import type { SideItem } from "@/lib/nav";
import type { PlantId } from "@/lib/plants";
import { AccountMenu } from "./account-menu";
import { PageTabs, Sidebar, type SideExtra } from "./sidebar";
import { StageTabs } from "./stage-tabs";

/** Kept for the pages that still name their place; the tabs now follow the URL (lib/nav.ts). */
export type MainPath = string;

/**
 * Top of every page: the bar with the logo, the department switcher and the department's pages (stage-tabs.tsx), in the department's colours (app/departments.css), the sidebar with the stage's
 * sub-processes and their sub-tabs, and a tab row for a sub-tab's own pages (sidebar.tsx). `query` is carried on the Cards links, so a chosen
 * card version stays chosen; `side` adds counts or sub-items to sidebar entries; `sideItems` gives a page without configured entries its own (its views). `active` is ignored.
 */
export async function MainNav({ plant, query = "", side, sideItems }: { plant: PlantId; active?: MainPath; query?: string; side?: SideExtra; sideItems?: SideItem[] }) {
  // Only the pages the reader may open are shown (lib/access/pages.ts); null = every page.
  const user = (await auth())?.user;
  const pages = isDeveloper(user) ? null : (user?.pages ?? {});
  return (
    <>
      <div className="topbar [view-transition-name:topbar]">
        <StageTabs plant={plant} query={query} account={<AccountMenu />} pages={pages} />
        <Suspense fallback={null}>
          <Sidebar plant={plant} query={query} extra={side} items={sideItems} pages={pages} />
        </Suspense>
      </div>
      <Suspense fallback={null}>
        <PageTabs plant={plant} query={query} extra={side} items={sideItems} pages={pages} />
      </Suspense>
      {isMd(user) && <ReadSelection />}
    </>
  );
}
