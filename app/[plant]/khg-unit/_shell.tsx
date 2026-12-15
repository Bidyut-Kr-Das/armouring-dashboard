import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { auth } from "@/auth";
import { MainNav } from "@/components/dash/main-nav";
import { Panel } from "@/components/ui/panel";
import { PageHeader } from "@/components/ui/page-header";
import { ddMonYy } from "@/lib/cards/calendar";
import { khgHomeOf, mayOpenKhgSection } from "@/lib/khg-unit/access";
import { KHG_UNIT, type Subject } from "@/lib/khg-unit/data";
import type { PlantId } from "@/lib/plants";

/**
 * Top bar and header of the Cable Manufacturing unit New pages (the MD's Kharagpur expansion brief); its pages are in the
 * sidebar (lib/nav.ts). Admin and directors only: the brief carries vendor quotes and internal decisions. The view-only
 * "capgoods" login opens the Capital goods purchase section only; any other section sends it there (lib/khg-unit/access.ts).
 */
export async function KhgShell({ plant, section, title, children }: { plant: PlantId; section: string; title: string; children: ReactNode }) {
  const user = (await auth())?.user;
  const allowed = mayOpenKhgSection(user, section);
  const home = allowed ? null : khgHomeOf(user);
  if (home) redirect(home);
  return (
    <>
      <header className="sticky top-(--bar,0px) z-20 border-b border-line-2 bg-surface print:static">
        <MainNav plant={plant} />
      </header>
      <main className="w-full flex-1 space-y-6 px-4 pb-16 pt-6 sm:px-6">
        <PageHeader title={`${KHG_UNIT.title} – ${title}`} subtitle={`Kharagpur expansion and capacity enhancement · owner ${KHG_UNIT.owner} · status as of ${ddMonYy(KHG_UNIT.asOf)}`} />
        {!user ? (
          <p className="text-md">
            Sign in to see this project.{" "}
            <Link className="text-accent underline" href={`/login?callbackUrl=${encodeURIComponent(`/${plant}/khg-unit`)}`}>
              Sign in
            </Link>
          </p>
        ) : !allowed ? (
          <p className="text-md">This project is open to the MD, the directors and the admin only.</p>
        ) : (
          <>
            <p className="text-label text-ink-2">{KHG_UNIT.rule}</p>
            {children}
          </>
        )}
      </main>
    </>
  );
}

/** One subject of the brief: its links (sheets / apps) and its status lines with their headings. */
export function SubjectPanel({ s }: { s: Subject }) {
  return (
    <Panel id={`s-${s.no.replace(".", "-")}`} title={`${s.no} ${s.title}`}>
      {s.links.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-label">
          {s.links.map((l) => (
            <li key={l.url}>
              <a className="text-accent underline" href={l.url} target="_blank" rel="noreferrer">
                {l.label}
              </a>
            </li>
          ))}
        </ul>
      )}
      <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[12rem_1fr]">
        {s.lines.map(([h, t]) => (
          <div key={h} className="contents">
            <dt className={`text-label font-semibold ${h === "Open" ? "text-critical" : h === "Next" ? "text-warning" : "text-ink-2"}`}>{h}</dt>
            <dd className="text-md">{t}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

/** The page's inner tab row: one table per tab (CLAUDE.md, one table per page). Plain links, so it works without JavaScript. */
export function InnerTabs<T extends { id: string; label: string }>({ label, tabs, current, href }: { label: string; tabs: T[]; current: string; href: (t: T) => string }) {
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-1 border-b border-line-2 pb-1.5">
      {tabs.map((t) => (
        <Link
          key={t.id}
          href={href(t)}
          aria-current={t.id === current ? "page" : undefined}
          className={`press ease-move inline-flex h-7 shrink-0 items-center rounded-sm px-2.5 text-md ${t.id === current ? "bg-accent-soft font-medium text-accent-ink" : "text-ink-2 hover:bg-hover"}`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
