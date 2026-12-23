"use client";

import { Plus, Send } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { SettingsSheet, Sheet } from "@/components/ui/sheet";
import { MODE_LABEL, NOTIFY_MODES, type Notify, type NotifyMode } from "@/lib/escalation/notify";
import type { Row } from "@/lib/tables/shared";
import { removePerson, saveNotify, savePerson } from "./actions";

const OPEN_EVENT = "escalation-matrix:open";

/** A user a person can be linked to; `whatsapp`: a mobile number is saved on the user (the number stays on Page access). */
export type MatrixUser = { id: string; label: string; email: string; whatsapp: boolean };
/** A section that escalates, with its people in order: the first is level 1. */
export type MatrixSection = { key: string; label: string; days: string; steps: { personId: string; name: string; afterDays: number }[] };
type Person = { id: string | null; name: string; userId: string; user: string; whatsapp: string };

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "Level 1 Sanjay, after 2 days · Level 2 MD, after 5 days": a section's whole ladder as it stands. */
const ladder = (s: MatrixSection) => s.steps.map((x, i) => `Level ${i + 1} ${x.name}, after ${x.afterDays} days`).join(" · ") || "Nobody yet";

/** The page's button for a new person (the sheet lives in MatrixPanel). */
export function AddPersonButton() {
  return (
    <Button variant="primary" onClick={() => window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: null }))}>
      <Plus className="size-3.5" aria-hidden />
      Add person
    </Button>
  );
}

const MODE_MEANS: Record<NotifyMode, string> = {
  off: "Nothing is sent. An escalation is still recorded on its page.",
  test: "Every mail and WhatsApp goes to the test user instead of the person it is for, marked as a test.",
  on: "Mail and WhatsApp go to each person's linked user.",
};

/** The switch of the escalation messages, one button away in the page header: off, test or on. */
export function SendingSettings({ start, users }: { start: Notify; users: MatrixUser[] }) {
  const [mode, setMode] = useState<NotifyMode>(start.mode);
  const [testUserId, setTestUserId] = useState(start.testUserId ?? "");
  const [said, setSaid] = useState<{ error?: string; done?: string }>({});
  const [pending, go] = useTransition();
  const u = users.find((x) => x.id === testUserId);
  return (
    <SettingsSheet label={`Sending: ${MODE_LABEL[start.mode].toLowerCase()}`} title="Mail and WhatsApp" icon={<Send className="size-3.5" aria-hidden />}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          go(async () => {
            const why = await saveNotify({ mode, testUserId });
            setSaid(why ? { error: why } : { done: "Saved." });
          });
        }}
      >
        <Field label="Sending">
          <Select value={mode} onChange={(e) => (setMode(e.target.value as NotifyMode), setSaid({}))} className="w-full">
            {NOTIFY_MODES.map((m) => (
              <option key={m} value={m}>
                {MODE_LABEL[m]}
              </option>
            ))}
          </Select>
        </Field>
        <p className="text-caption text-ink-2">{MODE_MEANS[mode]}</p>
        <Field label="Test user">
          <Select value={testUserId} onChange={(e) => (setTestUserId(e.target.value), setSaid({}))} className="w-full">
            <option value="">None</option>
            {users.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </Select>
        </Field>
        <p className="text-caption text-ink-2">{u ? `Mail ${u.email}. ${u.whatsapp ? "A WhatsApp number is saved on this user." : "No WhatsApp number on this user: only the mail will come."}` : "Used only while sending is on Test."}</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" loading={pending}>
            Save
          </Button>
          {said.error ? (
            <span role="alert" className="text-label text-critical">
              {said.error}
            </span>
          ) : said.done ? (
            <span role="status" className="text-label text-good">
              {said.done}
            </span>
          ) : null}
        </div>
      </form>
    </SettingsSheet>
  );
}

/** The people of the matrix; a row opens the person: where an escalation reaches them and at which level. */
export function MatrixPanel({ props, sections, users, mayEdit }: { props: ServerDataTableProps; sections: MatrixSection[]; users: MatrixUser[]; mayEdit: boolean }) {
  const [person, setPerson] = useState<Person | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = (e: Event) => {
      const r = (e as CustomEvent<Row | null>).detail;
      setPerson(r ? { id: String(r.id), name: String(r.name ?? ""), userId: String(r.userId ?? ""), user: String(r.user ?? ""), whatsapp: String(r.whatsapp ?? "") } : { id: null, name: "", userId: "", user: "", whatsapp: "" });
      setOpen(true);
    };
    window.addEventListener(OPEN_EVENT, on);
    return () => window.removeEventListener(OPEN_EVENT, on);
  }, []);
  return (
    <>
      <ServerDataTable {...props} rowEvent={OPEN_EVENT} />
      <Sheet open={open} onClose={() => setOpen(false)} title={person?.id ? person.name : "Add person"} width="36rem">
        {person && (mayEdit ? <PersonForm person={person} sections={sections} users={users} onDone={() => setOpen(false)} /> : <PersonView person={person} sections={sections} />)}
      </Sheet>
    </>
  );
}

/** Read only: the person's user, then section by section the level an escalation reaches them at. */
function PersonView({ person, sections }: { person: Person; sections: MatrixSection[] }) {
  return (
    <>
      <p className="text-label text-ink-2">{person.user ? `Linked user: ${person.user}. WhatsApp number: ${person.whatsapp.toLowerCase()}.` : "No user linked."}</p>
      <ul className="divide-y divide-line border-y border-line">
        {sections.map((s) => {
          const i = s.steps.findIndex((x) => x.personId === person.id);
          return (
            <li key={s.key} className="space-y-1 py-3">
              <p className="text-label font-medium text-ink">{s.label}</p>
              <p className="text-label text-ink">{i < 0 ? "Not escalated to them" : `Level ${i + 1} of ${s.steps.length}, after ${s.steps[i].afterDays} ${s.days}`}</p>
              <p className="text-caption text-ink-2">{ladder(s)}</p>
            </li>
          );
        })}
      </ul>
      <p className="text-caption text-ink-2">Only the admin and the developers can change this.</p>
    </>
  );
}

/** A person's name and user, then their level and days in each section. Saved together. */
function PersonForm({ person, sections, users, onDone }: { person: Person; sections: MatrixSection[]; users: MatrixUser[]; onDone: () => void }) {
  const [name, setName] = useState(person.name);
  const [userId, setUserId] = useState(person.userId);
  const [steps, setSteps] = useState(() =>
    Object.fromEntries(
      sections.map((s) => {
        const i = s.steps.findIndex((x) => x.personId === person.id);
        return [s.key, { level: i < 0 ? "" : String(i + 1), afterDays: i < 0 ? "" : String(s.steps[i].afterDays) }];
      }),
    ),
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, go] = useTransition();
  const u = users.find((x) => x.id === userId);
  const set = (key: string, patch: Partial<{ level: string; afterDays: string }>) => (setSteps((x) => ({ ...x, [key]: { ...x[key], ...patch } })), setError(null));
  const run = (act: () => Promise<string | null>) =>
    go(async () => {
      const why = await act();
      if (why) return setError(why);
      onDone();
    });
  const remove = () => {
    if (window.confirm(`Remove ${person.name} from the escalation matrix? They leave every section, and the levels after them move up.`)) run(() => removePerson(person.id!));
  };
  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => savePerson({ id: person.id, name, userId, steps: sections.map((s) => ({ section: s.key, ...steps[s.key] })) }));
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name">
          <Input value={name} onChange={(e) => (setName(e.target.value), setError(null))} required maxLength={80} />
        </Field>
        <Field label="Linked user">
          <Select value={userId} onChange={(e) => (setUserId(e.target.value), setError(null))} className="w-full">
            <option value="">Not linked</option>
            {users.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </Select>
        </Field>
        <p className="text-caption text-ink-2 sm:col-span-2">
          {u ? `Mail ${u.email}. ${u.whatsapp ? "A WhatsApp number is saved on this user." : "No WhatsApp number on this user: save it on Page access."}` : "Not linked: nothing can be sent to this person. A new user is added on Page access."}
        </p>
      </div>

      <section aria-labelledby="matrix-sections" className="space-y-1">
        <h3 id="matrix-sections" className="text-label font-semibold text-ink">
          Escalated to them in
        </h3>
        <ul className="divide-y divide-line border-y border-line">
          {sections.map((s) => {
            const others = s.steps.filter((x) => x.personId !== person.id).length;
            const v = steps[s.key];
            return (
              <li key={s.key} className="space-y-2.5 py-3">
                <div className="space-y-0.5">
                  <p className="text-label font-medium text-ink">{s.label}</p>
                  <p className="text-caption text-ink-2">{ladder(s)}</p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Level">
                    <Select value={v.level} onChange={(e) => set(s.key, { level: e.target.value })} className="w-full">
                      <option value="">Not escalated to them</option>
                      {Array.from({ length: others + 1 }, (_, i) => (
                        <option key={i} value={String(i + 1)}>
                          Level {i + 1}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label={cap(s.days)}>
                    <Input type="number" inputMode="numeric" min="0" step="1" value={v.afterDays} onChange={(e) => set(s.key, { afterDays: e.target.value })} disabled={v.level === ""} required={v.level !== ""} />
                  </Field>
                </div>
              </li>
            );
          })}
        </ul>
        <p className="pt-1 text-caption text-ink-2">Taking a level that someone holds moves them, and those after them, one level down.</p>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" loading={pending}>
          {person.id ? "Save" : "Add person"}
        </Button>
        {person.id && (
          <Button variant="quiet" disabled={pending} onClick={remove}>
            Remove from the matrix
          </Button>
        )}
        {error && (
          <span role="alert" className="basis-full text-label text-critical">
            {error}
          </span>
        )}
      </div>
    </form>
  );
}
