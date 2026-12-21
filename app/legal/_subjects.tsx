"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { Button, buttonClass } from "@/components/ui/button";
import { DateInput, showDay } from "@/components/ui/calendar";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import type { SubjectForm, SubjectView } from "@/lib/legal/store";
import { readSubject, saveSubject } from "./actions";
import { Area, Notes, Problem, RemindMe, Said, useAct, useRowOpen } from "./_parts";

/** The window event a click on a row sends (ServerDataTable rowEvent). */
const ROW = "legal-subject";

const BLANK: SubjectForm = { name: "", court: "", protection: "", nextDate: "", nextFor: "", nextUnknown: false, counsel: "", notes: "" };
const formOf = (s: SubjectView): SubjectForm => ({
  name: s.name, court: s.court ?? "", protection: s.protection ?? "", nextDate: s.nextDate ?? "", nextFor: s.nextFor ?? "", nextUnknown: s.nextUnknown, counsel: s.counsel ?? "", notes: s.notes ?? "",
});

function EditSubject({ id, start, onSaved, onCancel }: { id: string | null; start: SubjectForm; onSaved: () => void; onCancel: () => void }) {
  const [f, setF] = useState(start);
  const x = useAct(onSaved);
  const set = (k: keyof SubjectForm) => (v: string | boolean) => setF((o) => ({ ...o, [k]: v }));
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        x.run(() => saveSubject(id, f));
      }}
    >
      <Field label="Subject">
        <Input value={f.name} maxLength={120} required onChange={(e) => set("name")(e.target.value)} />
      </Field>
      <Field label="Court and case number">
        <Input value={f.court} maxLength={300} onChange={(e) => set("court")(e.target.value)} />
      </Field>
      <Area label="Protection or stay in force" value={f.protection} onChange={set("protection")} rows={2} />
      <div className="flex flex-col gap-1.5 text-label font-medium text-ink-2">
        Next date
        <DateInput label="Next date" value={f.nextDate} onChange={set("nextDate")} />
      </div>
      {!f.nextDate && <Checkbox label="There is a next date, but we do not know it yet" checked={f.nextUnknown} onChange={(e) => set("nextUnknown")(e.target.checked)} />}
      <Field label="What is on that date">
        <Input value={f.nextFor} maxLength={300} onChange={(e) => set("nextFor")(e.target.value)} />
      </Field>
      <Field label="Counsel">
        <Input value={f.counsel} maxLength={300} onChange={(e) => set("counsel")(e.target.value)} />
      </Field>
      <Area label="Notes" value={f.notes} onChange={set("notes")} rows={8} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary" loading={x.pending}>
          Save subject
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
      <Problem>{x.error}</Problem>
    </form>
  );
}

/** The subjects; a click on a row opens the case details, its notes and what was written to the manager in a side sheet. */
export function SubjectsTable({ props, mayWrite }: { props: ServerDataTableProps; mayWrite: boolean }) {
  // undefined = closed, null = a new subject, else the subject's id
  const [id, setId] = useState<string | null | undefined>(undefined);
  const [s, setS] = useState<SubjectView | "gone" | null>(null);
  const [edit, setEdit] = useState(false);
  const at = useRef(id);
  const load = useCallback(async (want: string) => {
    const got = await readSubject(want).catch(() => null);
    if (at.current === want) setS(got ?? "gone"); // a later open wins
  }, []);
  const open = (next: string | null | undefined) => {
    at.current = next;
    setId(next);
    setS(null);
    setEdit(false);
    if (next) void load(next);
  };
  useRowOpen(ROW, open);
  const shown = s && s !== "gone" ? s : null;
  const cards = (name: string) => `/legal/cards?subject=${encodeURIComponent(name)}`;
  return (
    <>
      {mayWrite && (
        <div>
          <Button variant="primary" onClick={() => open(null)}>
            <Plus className="size-4" aria-hidden />
            New subject
          </Button>
        </div>
      )}
      <ServerDataTable {...props} rowEvent={ROW} />
      <Sheet open={id !== undefined} onClose={() => open(undefined)} title={id === null ? "New subject" : (shown?.name ?? "Subject")} width="40rem">
        {id === null ? (
          <EditSubject id={null} start={BLANK} onSaved={() => open(undefined)} onCancel={() => open(undefined)} />
        ) : s === "gone" ? (
          <p className="text-label text-ink-2">This subject is not there, or you may not open it.</p>
        ) : !shown ? (
          <p className="text-label text-ink-3">Loading the subject...</p>
        ) : edit ? (
          <EditSubject
            id={shown.id}
            start={formOf(shown)}
            onSaved={() => {
              setEdit(false);
              void load(shown.id);
            }}
            onCancel={() => setEdit(false)}
          />
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <Link href={cards(shown.name)} className={buttonClass("primary")}>
                Action cards
              </Link>
              <RemindMe subject={shown.name} due={shown.nextDate} path={cards(shown.name)} />
              {mayWrite && <Button onClick={() => setEdit(true)}>Edit case details</Button>}
            </div>
            <Said label="Court and case">{shown.court}</Said>
            <Said label="Protection in force">{shown.protection}</Said>
            <Said label="Next date">{[shown.nextUnknown ? "Not known yet" : shown.nextDate && showDay(shown.nextDate), shown.nextFor].filter(Boolean).join(": ") || null}</Said>
            <Said label="Counsel">{shown.counsel}</Said>
            <Said label="Notes">{shown.notes}</Said>
            <Notes on={{ subject: shown.id }} notes={shown.mdNotes} mayWrite={mayWrite} reload={() => void load(shown.id)} />
          </>
        )}
      </Sheet>
    </>
  );
}
