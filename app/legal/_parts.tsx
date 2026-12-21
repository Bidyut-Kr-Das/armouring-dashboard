"use client";

import { useEffect, useEffectEvent, useState, useTransition, type ReactNode } from "react";
import { BellPlus } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/field";
import { dateTime } from "@/lib/format";
import { NOTE_KINDS, reminderLink } from "@/lib/legal/rules";
import type { Answer, NoteView, On } from "@/lib/legal/store";
import type { Row } from "@/lib/tables/shared";
import { addNote, answerNote, removeNote } from "./actions";

/** Runs an action and keeps its error; `then` follows a save. */
export function useAct(then: () => void) {
  const [error, setError] = useState<string | null>(null);
  const [pending, go] = useTransition();
  const run = (act: () => Promise<Answer>, done?: () => void) =>
    go(async () => {
      const why = await act().catch(() => "Could not save. Try again.");
      setError(why);
      if (why) return;
      done?.();
      then();
    });
  return { error, pending, run };
}

/** Opens a table row by its id when it is clicked: the table sends the row in a window event of this name. */
export function useRowOpen(name: string, open: (id: string) => void) {
  const heard = useEffectEvent((e: Event) => open(String((e as CustomEvent<Row>).detail.id)));
  useEffect(() => {
    const on = (e: Event) => heard(e);
    window.addEventListener(name, on);
    return () => window.removeEventListener(name, on);
  }, [name]);
}

export const Problem = ({ children }: { children: string | null }) =>
  children ? (
    <p role="alert" className="text-label text-bad">
      {children}
    </p>
  ) : null;

export const area = "min-h-20 w-full resize-y rounded-control border border-line bg-surface px-3 py-2 text-body font-normal text-ink placeholder:text-ink-3 hover:border-ink-3";

export function Area({ label, value, onChange, rows = 3, placeholder, required }: { label: string; value: string; onChange: (v: string) => void; rows?: number; placeholder?: string; required?: boolean }) {
  return (
    <Field label={label}>
      <textarea className={area} rows={rows} value={value} placeholder={placeholder} required={required} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2" aria-label={title}>
      <h3 className="text-title font-semibold text-ink">{title}</h3>
      {children}
    </section>
  );
}

/** A labelled text that keeps its line breaks; "–" when there is none. */
export const Said = ({ label, children }: { label: string; children: string | null }) => (
  <div className="space-y-0.5">
    <h4 className="text-label font-medium text-ink-2">{label}</h4>
    <p className="whitespace-pre-wrap break-words text-body text-ink">{children || "–"}</p>
  </div>
);

/** Opens Google Calendar's new-event page filled in; the reader saves it there, on the calendar of the account signed in. */
export function RemindMe({ subject, due, path }: { subject: string; due: string | null; path: string }) {
  return (
    <a
      className={buttonClass()}
      href="https://calendar.google.com/"
      onClick={(e) => (e.currentTarget.href = reminderLink(subject, due, `${window.location.origin}${path}`))}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Remind me: opens Google Calendar in a new tab"
    >
      <BellPlus className="size-4" aria-hidden />
      Remind me
    </a>
  );
}

function Note({ n, mayWrite, reload }: { n: NoteView; mayWrite: boolean; reload: () => void }) {
  const x = useAct(reload);
  const [reply, setReply] = useState("");
  const [open, setOpen] = useState(false);
  return (
    <li className="space-y-2 border-b border-line py-3 last:border-b-0">
      <div className="space-y-0.5">
        <p className="whitespace-pre-wrap break-words text-body text-ink">
          <b className="font-semibold">{n.kind}:</b> {n.body}
        </p>
        <p className="num text-caption text-ink-3">
          {n.by}, {dateTime(new Date(n.at))}
        </p>
      </div>
      {n.reply ? (
        <div className="space-y-0.5 rounded-panel bg-accent-soft px-3 py-2">
          <p className="whitespace-pre-wrap break-words text-body text-ink">{n.reply}</p>
          <p className="num text-caption text-ink-2">
            {n.replyBy}, {n.replyAt && dateTime(new Date(n.replyAt))}
          </p>
        </div>
      ) : (
        mayWrite && (
          <div className="space-y-2">
            {open ? (
              <form
                className="space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  x.run(() => answerNote(n.id, reply));
                }}
              >
                <Area label="Answer" value={reply} onChange={setReply} rows={2} required />
                <div className="flex gap-2">
                  <Button type="submit" variant="primary" loading={x.pending}>
                    Save answer
                  </Button>
                  <Button onClick={() => setOpen(false)}>Cancel</Button>
                </div>
              </form>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-label text-ink-2">Waiting for an answer</span>
                <Button className="h-7" onClick={() => setOpen(true)}>
                  Answer
                </Button>
                {n.mine && (
                  <Button className="h-7" loading={x.pending} onClick={() => x.run(() => removeNote(n.id))}>
                    Remove
                  </Button>
                )}
              </div>
            )}
            <Problem>{x.error}</Problem>
          </div>
        )
      )}
    </li>
  );
}

/** What was written to the legal manager on this card or subject, each with its answer, and the form for a new one. */
export function Notes({ on, notes, mayWrite, reload }: { on: On; notes: NoteView[]; mayWrite: boolean; reload: () => void }) {
  const x = useAct(reload);
  const [kind, setKind] = useState<string>(NOTE_KINDS[0]);
  const [body, setBody] = useState("");
  return (
    <Section title="Suggestions and instructions">
      {notes.length ? (
        <ul>
          {notes.map((n) => (
            <Note key={`${n.id}:${!!n.reply}`} n={n} mayWrite={mayWrite} reload={reload} />
          ))}
        </ul>
      ) : (
        <p className="text-label text-ink-3">None yet.</p>
      )}
      {mayWrite && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            x.run(() => addNote(on, kind, body), () => setBody(""));
          }}
        >
          <Field label="This is a">
            <Select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="Suggestion">Suggestion: the manager gives advice on it</option>
              <option value="Instruction">Instruction: the manager follows it</option>
            </Select>
          </Field>
          <Area label="Your words" value={body} onChange={setBody} required />
          <Button type="submit" variant="primary" loading={x.pending}>
            Give suggestion
          </Button>
          <Problem>{x.error}</Problem>
        </form>
      )}
    </Section>
  );
}
