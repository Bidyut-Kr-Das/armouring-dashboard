"use client";

import { Check, KeyRound, Plus, RotateCcw, ShieldCheck, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { cn } from "@/components/table/ui";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { rolePages, type AccessSection, type Grants, type Level } from "@/lib/access/pages";
import { ROLE_DEFS, roleDef } from "@/lib/access/roles";
import { dateTime } from "@/lib/format";
import type { Row } from "@/lib/tables/shared";
import { RowFormulas } from "./_formulas";
import { createUser, resetPassword, saveAccess, saveMobile, sendMobileInvite, signOutEverywhere } from "./actions";

const OPEN_EVENT = "dev-access:open";
const ADD_EVENT = "dev-access:add";

/** The page's button for a new person (the sheet lives in AccessPanel). */
export function AddPersonButton() {
  return (
    <Button variant="primary" onClick={() => window.dispatchEvent(new Event(ADD_EVENT))}>
      <Plus className="size-3.5" aria-hidden />
      Add person
    </Button>
  );
}

/** "3 h ago", "2 days ago"; the full time is in the title. */
function ago(at: unknown): string {
  if (!at) return "Never";
  const m = Math.round((Date.now() - new Date(String(at)).getTime()) / 60_000);
  if (m < 1) return "Just now";
  if (m < 60) return `${m} min ago`;
  if (m < 48 * 60) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} days ago`;
}

const grantsOf = (row: Row): Grants =>
  Object.fromEntries(
    String(row.grants ?? "")
      .split(",")
      .filter(Boolean)
      .map((g) => {
        const i = g.lastIndexOf(":");
        return [g.slice(0, i), g.slice(i + 1) === "w" ? "write" : "read"];
      }),
  );

/** The people table; a row opens that person's sheet. */
export function AccessPanel({ props, sections }: { props: ServerDataTableProps; sections: AccessSection[] }) {
  const [row, setRow] = useState<Row | null>(null);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const total = sections.reduce((n, s) => n + s.pages.length, 0);
  useEffect(() => {
    const on = (e: Event) => {
      setRow((e as CustomEvent<Row>).detail);
      setOpen(true);
    };
    const add = () => setAdding(true);
    window.addEventListener(OPEN_EVENT, on);
    window.addEventListener(ADD_EVENT, add);
    return () => {
      window.removeEventListener(OPEN_EVENT, on);
      window.removeEventListener(ADD_EVENT, add);
    };
  }, []);
  // The editor asks before closing over unsaved changes; it registers how here.
  const guardRef = useRef<() => boolean>(() => true);
  const close = () => guardRef.current() && setOpen(false);

  return (
    <>
      <ServerDataTable
        {...props}
        rowEvent={OPEN_EVENT}
        cells={{
          name: (r) => (
            <span className="flex min-w-0 items-center gap-2.5">
              <Avatar name={String(r.name ?? "")} email={String(r.email ?? "")} image={r.image ? String(r.image) : null} size={28} />
              <span className="truncate font-medium text-ink">{String(r.name ?? "")}</span>
            </span>
          ),
          role: (r) => <RoleBadge role={String(r.role)} />,
          signIn: (r) => <SignIn how={String(r.signIn)} />,
          pages: (r) => <PagesCell pages={Number(r.pages)} writes={Number(r.writes)} total={total} />,
          lastLoginAt: (r) => (
            <span className="num text-ink-2" title={r.lastLoginAt ? dateTime(new Date(String(r.lastLoginAt))) : undefined}>
              {ago(r.lastLoginAt)}
            </span>
          ),
        }}
      />
      <Sheet
        open={open}
        onClose={close}
        title={row ? `Access for ${row.name}` : "Access"}
        width="40rem"
        bare
        header={row && <PersonHead row={row} />}
      >
        {row && <PersonEditor key={String(row.id)} row={row} sections={sections} total={total} guardRef={guardRef} />}
      </Sheet>
      <Sheet open={adding} onClose={() => setAdding(false)} title="Add a person">
        <NewPerson onClose={() => setAdding(false)} />
      </Sheet>
    </>
  );
}

/**
 * A new person, added on the spot (user, 23-Dec-26): name, email, role and, if known, mobile. They start with the role's
 * pages; the temporary password is shown once, here. Their pages are then changed from their row, as for anyone.
 */
function NewPerson({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [f, setF] = useState({ name: "", email: "", mobile: "", role: "viewer" });
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<{ temp: string; name: string; email: string; role: string; mobile: string } | null>(null);
  const [busy, start] = useTransition();
  const set = (patch: Partial<typeof f>) => (setF((x) => ({ ...x, ...patch })), setError(null));
  if (made)
    return (
      <>
        <p role="status" className="flex items-start gap-2 text-label text-good">
          <Check className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {made.name} is added as {roleDef(made.role).label}, with that role&apos;s pages.
          </span>
        </p>
        <div className="space-y-1.5 rounded-sm bg-accent-soft px-3.5 py-3 text-label text-accent-ink">
          <p>Temporary password, shown only now</p>
          <code className="block select-all font-mono text-body font-semibold">{made.temp}</code>
          <p className="text-caption font-normal">
            Give it to {made.name}. They sign in with {made.email} and this password, then set their own. With a Google account of that email they can use Google instead.
          </p>
        </div>
        <p className="text-caption text-ink-2">
          {made.mobile ? "Their mobile number is saved: open them in the list to send the WhatsApp invite, or to change their pages." : "Open them in the list to change their pages or add a mobile number."}
        </p>
        <div className="flex flex-wrap gap-3">
          <Button variant="primary" className="max-sm:flex-1" onClick={onClose}>
            Done
          </Button>
          <Button className="max-sm:flex-1" onClick={() => (setMade(null), setF({ name: "", email: "", mobile: "", role: f.role }))}>
            Add another
          </Button>
        </div>
      </>
    );
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await createUser(f);
          if (!r.ok) return setError(r.error);
          setMade({ temp: r.temp, name: f.name.trim(), email: f.email.trim().toLowerCase(), role: f.role, mobile: f.mobile.trim() });
          router.refresh();
        });
      }}
    >
      <Field label="Name">
        <Input value={f.name} onChange={(e) => set({ name: e.target.value })} required maxLength={100} autoComplete="off" />
      </Field>
      <Field label="Email">
        <Input type="email" inputMode="email" value={f.email} onChange={(e) => set({ email: e.target.value })} required maxLength={200} autoComplete="off" autoCapitalize="none" />
      </Field>
      <Field label="Mobile number (optional)">
        <Input type="tel" inputMode="numeric" value={f.mobile} onChange={(e) => set({ mobile: e.target.value })} placeholder="10-digit mobile" autoComplete="off" />
      </Field>
      <Field label="Role">
        <Select value={f.role} onChange={(e) => set({ role: e.target.value })} className="w-full">
          {ROLE_DEFS.map((r) => (
            <option key={r.key} value={r.key}>
              {r.label}
              {r.legacy ? " (earlier role)" : ""}
            </option>
          ))}
        </Select>
      </Field>
      <p className="text-caption text-ink-2">{roleDef(f.role).description}</p>
      {error && (
        <p role="alert" className="text-label text-critical">
          {error}
        </p>
      )}
      <Button type="submit" variant="primary" loading={busy} className="max-sm:w-full">
        Add person
      </Button>
    </form>
  );
}

/** A role as a quiet badge; the two roles with every right are tinted, so they stand out in the list. */
function RoleBadge({ role }: { role: string }) {
  const strong = role === "developer" || role === "admin";
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-caption whitespace-nowrap", strong ? "bg-accent-soft text-accent-ink" : "bg-ground text-ink-2")}>
      {role === "developer" && <ShieldCheck className="size-3.5" aria-hidden />}
      {roleDef(role).label}
    </span>
  );
}

/** Google's "G", for the sign-in method; the brand mark, not decoration. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5 shrink-0" aria-hidden>
      <path fill="#4285F4" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2-1.9 3.3-4.7 3.3-8Z" />
      <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.8c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23Z" />
      <path fill="#FBBC05" d="M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7.1H2.1a11 11 0 0 0 0 9.8l3.7-2.8Z" />
      <path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.6l3.2-3.2A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4Z" />
    </svg>
  );
}

function SignIn({ how }: { how: string }) {
  if (how === "Not signed in yet") return <span className="text-ink-3">Not signed in yet</span>;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-ink-2">
      {how.startsWith("Google") && <GoogleMark />}
      {how !== "Google" && <KeyRound className="size-3.5 shrink-0 text-ink-3" aria-hidden />}
      {how}
    </span>
  );
}

/** How much of the app a person opens: a thin meter and the words; none is the one state that needs a developer. */
function PagesCell({ pages, writes, total }: { pages: number; writes: number; total: number }) {
  if (pages < 0) return <span className="text-ink-2">Every page</span>;
  if (pages === 0)
    return (
      <span className="inline-flex items-center gap-1 rounded-sm bg-warning-bg px-2 py-0.5 text-caption whitespace-nowrap text-warning">
        <TriangleAlert className="size-3.5" aria-hidden />
        No pages yet
      </span>
    );
  return (
    <span className="flex items-center justify-end gap-2.5">
      <Meter read={pages} write={writes} total={total} />
      <span className="num whitespace-nowrap text-ink-2">
        {pages} of {total}
        {writes > 0 && <span className="text-ink-3">, {writes} write</span>}
      </span>
    </span>
  );
}

/** Pages read (navy mist) and written (navy) out of all, as one bar. */
function Meter({ read, write, total, wide }: { read: number; write: number; total: number; wide?: boolean }) {
  return (
    <span aria-hidden className={cn("relative flex h-1.5 shrink-0 overflow-hidden rounded-full bg-ground", wide ? "w-full" : "w-14")}>
      <span className="absolute inset-y-0 left-0 bg-primary-tint ring-1 ring-primary/15 transition-[width] duration-300 ease-out motion-reduce:transition-none" style={{ width: `${(read / total) * 100}%` }} />
      <span className="absolute inset-y-0 left-0 bg-primary transition-[width] duration-300 ease-out motion-reduce:transition-none" style={{ width: `${(write / total) * 100}%` }} />
    </span>
  );
}

function PersonHead({ row }: { row: Row }) {
  return (
    <div className="flex items-center gap-4">
      <Avatar name={String(row.name ?? "")} email={String(row.email ?? "")} image={row.image ? String(row.image) : null} size={56} />
      <div className="min-w-0">
        <h2 className="truncate text-title">{String(row.name ?? "")}</h2>
        <p className="truncate text-label text-ink-2">{String(row.email ?? "")}</p>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption">
          <SignIn how={String(row.signIn)} />
          {row.lastLoginAt ? (
            <span className="num text-ink-3" title={dateTime(new Date(String(row.lastLoginAt)))}>
              Last signed in {ago(row.lastLoginAt).toLowerCase()}
            </span>
          ) : null}
        </p>
      </div>
    </div>
  );
}

const same = (a: Grants, b: Grants) => Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, v]) => b[k] === v);

/** One person: their role, then every page by section with read or write. Saved together. */
function PersonEditor({ row, sections, total, guardRef }: { row: Row; sections: AccessSection[]; total: number; guardRef: { current: () => boolean } }) {
  const router = useRouter();
  const [saved, setSaved] = useState({ role: String(row.role), pages: grantsOf(row) });
  const [role, setRole] = useState(saved.role);
  const [pages, setPages] = useState<Grants>(saved.pages);
  const [status, setStatus] = useState<{ kind: "saved" } | { kind: "error"; text: string } | null>(null);
  const [saving, start] = useTransition();
  const dev = role === "developer";

  const changes = useMemo(() => {
    const keys = new Set([...Object.keys(pages), ...Object.keys(saved.pages)]);
    return [...keys].filter((k) => pages[k] !== saved.pages[k]).length + (role !== saved.role ? 1 : 0);
  }, [pages, role, saved]);
  const dirty = changes > 0;
  useEffect(() => {
    guardRef.current = () => !dirty || window.confirm("Close without saving? Your changes to this person will be lost.");
  }, [dirty, guardRef]);

  const edit = (next: Grants) => {
    setPages(next);
    setStatus(null);
  };
  const setPage = (key: string, level: Level | null) => {
    const next = { ...pages };
    if (level) next[key] = level;
    else delete next[key];
    edit(next);
  };
  const setSection = (s: AccessSection, level: Level | null) => {
    const next = { ...pages };
    for (const p of s.pages) {
      if (level) next[p.key] = level;
      else delete next[p.key];
    }
    edit(next);
  };
  const save = () =>
    start(async () => {
      const r = await saveAccess({ id: String(row.id), role, pages: dev ? {} : pages });
      if (!r.ok) return setStatus({ kind: "error", text: r.error });
      setSaved({ role, pages: dev ? {} : pages });
      if (dev) setPages({});
      setStatus({ kind: "saved" });
      router.refresh();
    });

  const open = Object.keys(pages).length;
  const writes = Object.values(pages).filter((v) => v === "write").length;
  const template = rolePages(role);

  return (
    <>
      <div className="min-h-0 flex-1 space-y-7 overflow-y-auto overscroll-contain p-5">
        <section aria-labelledby="role-h" className="space-y-2">
          <h3 id="role-h" className="text-label font-semibold">
            Role
          </h3>
          <select
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              setStatus(null);
            }}
            aria-describedby="role-d"
            className="h-9 w-full max-w-sm rounded-control border border-line bg-surface px-2.5 text-label text-ink hover:border-ink-3 pointer-coarse:h-11 pointer-coarse:text-body"
          >
            {ROLE_DEFS.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
                {r.legacy ? " (earlier role)" : ""}
              </option>
            ))}
          </select>
          <p id="role-d" className="max-w-prose text-caption font-normal text-ink-2">
            {roleDef(role).description}
          </p>
        </section>

        <MobileSignIn row={row} />

        <PasswordReset row={row} />

        <section aria-labelledby="pages-h" className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
            <div className="min-w-0 space-y-1.5">
              <h3 id="pages-h" className="text-label font-semibold">
                Pages
              </h3>
              {!dev && (
                <div className="flex items-center gap-2.5">
                  <span className="w-40">
                    <Meter read={open} write={writes} total={total} wide />
                  </span>
                  <span className="num text-caption font-normal text-ink-2" aria-live="polite">
                    {open} of {total} open, {writes} can write
                  </span>
                </div>
              )}
            </div>
            {!dev && (
              <div className="flex items-center gap-1">
                <Button variant="quiet" className="h-8 px-2.5" disabled={same(pages, template)} onClick={() => edit(template)} title={`Set the pages every ${roleDef(role).label} starts with`}>
                  Use role defaults
                </Button>
                <Button variant="quiet" className="h-8 px-2.5" disabled={open === 0} onClick={() => edit({})}>
                  Clear all
                </Button>
              </div>
            )}
          </div>

          {dev ? (
            <p className="flex items-start gap-2.5 rounded-sm bg-accent-soft px-3.5 py-3 text-label text-accent-ink">
              <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
              Developers open every page and can change everything, including this panel. No page list is kept for them.
            </p>
          ) : (
            <div className="divide-y divide-line border-y border-line">
              {sections.map((s) => (
                <SectionRows key={s.key} section={s} pages={pages} setPage={setPage} setSection={setSection} />
              ))}
            </div>
          )}
        </section>

        {!dev && <RowFormulas id={String(row.id)} pages={saved.pages} sections={sections} />}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-t border-line bg-surface px-5 py-3">
        <p className="min-w-0 text-caption max-sm:basis-full sm:flex-1" role="status" aria-live="polite">
          {status?.kind === "error" ? (
            <span className="font-medium text-critical">{status.text}</span>
          ) : dirty ? (
            <span className="text-ink-2">
              {changes} unsaved {changes === 1 ? "change" : "changes"}
            </span>
          ) : status?.kind === "saved" ? (
            <span className="inline-flex items-center gap-1 text-good">
              <Check className="size-3.5" aria-hidden />
              Saved. Applies on their next click.
            </span>
          ) : (
            <span className="text-ink-3">No changes</span>
          )}
        </p>
        <Button
          className="max-sm:flex-1"
          disabled={!dirty || saving}
          onClick={() => {
            setRole(saved.role);
            edit(saved.pages);
          }}
        >
          <RotateCcw className="size-3.5" aria-hidden />
          Undo changes
        </Button>
        <Button variant="primary" className="max-sm:flex-1" disabled={!dirty} loading={saving} onClick={save}>
          Save changes
        </Button>
      </div>
    </>
  );
}

/** A section: its tick (all, some, none of its pages), a Read / Write for all of them, then each page with its own. */
function SectionRows({ section, pages, setPage, setSection }: { section: AccessSection; pages: Grants; setPage: (k: string, l: Level | null) => void; setSection: (s: AccessSection, l: Level | null) => void }) {
  const on = section.pages.filter((p) => pages[p.key]);
  const all = on.length === section.pages.length;
  const levels = new Set(on.map((p) => pages[p.key]));
  const sectionLevel = all && levels.size === 1 ? [...levels][0] : null;
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (box.current) box.current.indeterminate = on.length > 0 && !all;
  }, [on.length, all]);
  const id = useId();

  return (
    <div className="py-1.5">
      <div className="flex min-h-10 items-center gap-3 pointer-coarse:min-h-12">
        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
          <input
            ref={box}
            type="checkbox"
            checked={all}
            // Ticking a section opens all its pages, read only to start (the user, 15-Dec-26); writing is chosen per page.
            onChange={() => setSection(section, all ? null : "read")}
            className="size-4 shrink-0 accent-[var(--primary)] pointer-coarse:size-5"
            aria-describedby={`${id}-n`}
          />
          <span className="truncate text-label font-semibold text-ink max-sm:whitespace-normal">{section.label}</span>
          <span id={`${id}-n`} className="num shrink-0 text-caption text-ink-3">
            {on.length} of {section.pages.length}
          </span>
        </label>
        <LevelPicker name={`${id}-all`} label={`All of ${section.label}`} value={sectionLevel} onChange={(l) => setSection(section, l)} />
      </div>
      <ul className="pb-1.5">
        {section.pages.map((p) => {
          const level = pages[p.key] ?? null;
          return (
            <li key={p.key} className="flex min-h-9 items-center gap-3 rounded-sm pl-7 hover:bg-ground/70 max-sm:pl-3 pointer-coarse:min-h-11">
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 self-stretch">
                <input type="checkbox" checked={!!level} onChange={() => setPage(p.key, level ? null : "read")} className="size-4 shrink-0 accent-[var(--primary)] pointer-coarse:size-5" />
                <span className={cn("truncate text-label max-sm:whitespace-normal max-sm:py-1", level ? "text-ink" : "text-ink-2")}>{p.label}</span>
              </label>
              <LevelPicker name={`${id}-${p.key}`} label={p.label} value={level} onChange={(l) => setPage(p.key, l)} dim={!level} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Read or Write, as two linked choices (radio buttons underneath, so arrow keys move between them). Picking one on an
 * unticked page opens it at that level; with nothing picked (a closed page, or a section of mixed levels) neither is on.
 */
function LevelPicker({ name, label, value, onChange, dim }: { name: string; label: string; value: Level | null; onChange: (l: Level) => void; dim?: boolean }) {
  return (
    <div role="radiogroup" aria-label={`${label}: read or write`} className={cn("flex shrink-0 rounded-sm border border-line bg-surface p-0.5 transition-opacity duration-150", dim && "opacity-55 hover:opacity-100 focus-within:opacity-100")}>
      {(["read", "write"] as const).map((l) => (
        <label
          key={l}
          className={cn(
            "press relative flex h-6 w-14 cursor-pointer items-center justify-center rounded-[3px] text-caption transition-colors duration-150 pointer-coarse:h-9 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-primary",
            value === l ? (l === "write" ? "bg-primary font-semibold text-white" : "bg-accent-soft font-semibold text-accent-ink") : "text-ink-2 hover:text-ink",
          )}
        >
          <input type="radio" name={name} value={l} checked={value === l} onChange={() => onChange(l)} className="sr-only" />
          {l === "read" ? "Read" : "Write"}
        </label>
      ))}
    </div>
  );
}

/**
 * Mobile sign-in (user, 21-Dec-26): the number this person signs in with (the first time they get a WhatsApp code and set a
 * password), and ending their sessions on every device. Saved on its own, apart from the role and pages.
 */
function MobileSignIn({ row }: { row: Row }) {
  const router = useRouter();
  const [mobile, setMobile] = useState(String(row.mobile ?? ""));
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) =>
    start(async () => {
      const r = await fn();
      setSaid(r.ok ? { ok: true, text: done } : { ok: false, text: r.error });
      if (r.ok) router.refresh();
    });
  return (
    <section aria-labelledby="mobile-h" className="space-y-2">
      <h3 id="mobile-h" className="text-label font-semibold">Mobile sign-in</h3>
      <div className="flex max-w-sm gap-2">
        <input
          value={mobile}
          onChange={(e) => { setMobile(e.target.value); setSaid(null); }}
          type="tel" inputMode="numeric" placeholder="10-digit mobile" aria-label="Mobile number"
          className="h-9 min-w-0 flex-1 rounded-control border border-line bg-surface px-2.5 text-label text-ink hover:border-ink-3 pointer-coarse:h-11 pointer-coarse:text-body"
        />
        <Button disabled={busy || mobile === String(row.mobile ?? "")} onClick={() => run(() => saveMobile({ id: String(row.id), mobile }), mobile ? "Saved. They get a WhatsApp code the first time they sign in." : "Removed.")}>Save number</Button>
      </div>
      <p className="max-w-prose text-caption font-normal text-ink-2">
        {row.mobile ? (row.mobilePassword ? "Their mobile password is set." : "No mobile password yet: they set it with a WhatsApp code.") : "With a number here, they can sign in with it besides their email."}
      </p>
      {row.mobile ? <Button variant="quiet" disabled={busy} onClick={() => run(() => sendMobileInvite(String(row.id)), `Invite sent on WhatsApp to ${String(row.mobile)}.`)}>Send invite on WhatsApp</Button> : null}
      <Button variant="quiet" disabled={busy} onClick={() => run(() => signOutEverywhere(String(row.id)), "Signed out on every device.")}>Sign out on every device</Button>
      {said && <p role={said.ok ? "status" : "alert"} className={cn("text-caption", said.ok ? "text-good" : "text-critical")}>{said.text}</p>}
    </section>
  );
}

/**
 * Password reset (user, 22-Dec-26): only for a person who signs in with a password (email or mobile), never a Google
 * sign-in. The temporary password is shown once, here; they sign in with it and must set their own before any page opens.
 */
function PasswordReset({ row }: { row: Row }) {
  const router = useRouter();
  const [temp, setTemp] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const name = String(row.name ?? "this person");
  const reset = () => {
    if (!window.confirm(`Reset the password of ${name}? Their present password stops working and they are signed out on every device.`)) return;
    start(async () => {
      const r = await resetPassword(String(row.id));
      setError(r.ok ? null : r.error);
      if (!r.ok) return;
      setTemp(r.temp);
      router.refresh();
    });
  };
  return (
    <section aria-labelledby="password-h" className="space-y-2">
      <h3 id="password-h" className="text-label font-semibold">Password</h3>
      {!row.hasPassword && !row.mobilePassword ? (
        <p className="max-w-prose text-caption font-normal text-ink-2">No password to reset: this person has not set one.</p>
      ) : (
        <>
          {temp ? (
            <div role="status" className="max-w-sm space-y-1.5 rounded-sm bg-accent-soft px-3.5 py-3 text-label text-accent-ink">
              <p>Temporary password, shown only now</p>
              <code className="block select-all font-mono text-body font-semibold">{temp}</code>
              <p className="text-caption font-normal">Give it to {name}. They sign in with it, then set their own.</p>
            </div>
          ) : (
            <p className="max-w-prose text-caption font-normal text-ink-2">
              {row.mustSetPassword ? "Reset: they have not set their own password yet." : "A reset gives a temporary password; they set their own at the next sign-in."}
            </p>
          )}
          <Button variant="quiet" loading={busy} onClick={reset}>{temp || row.mustSetPassword ? "Reset again" : "Reset password"}</Button>
        </>
      )}
      {error && <p role="alert" className="text-caption text-critical">{error}</p>}
    </section>
  );
}
