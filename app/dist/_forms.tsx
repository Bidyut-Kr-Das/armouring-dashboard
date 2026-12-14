"use client";

import { useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { MODES, nextStages, type ContactForm, type Stage } from "@/lib/dist/followup";
import type { FlagAct } from "@/lib/dist/rules";
import { actOnFlag, addContact, assignProjectBills, changeHod, changeOwner, checkFlagsNow, saveRule, setReminder } from "./actions";

export type Choice = { id: string; label: string };

function Said({ error, done }: { error: string | null; done?: string | null }) {
  if (error)
    return (
      <span role="alert" className="text-label text-critical">
        {error}
      </span>
    );
  return done ? (
    <span role="status" className="text-label text-good">
      {done}
    </span>
  ) : null;
}

/** Runs an action and keeps its answer: an error to show, or the done line. */
function useAct() {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, go] = useTransition();
  const run = (act: () => Promise<{ error: string | null; done?: string }>) =>
    go(async () => {
      const r = await act();
      setError(r.error);
      setDone(r.error ? null : (r.done ?? "Saved."));
    });
  return { error, done, pending, run };
}

function Form({ onSubmit, children, className = "grid gap-4 sm:grid-cols-2 lg:grid-cols-4" }: { onSubmit: () => void; children: ReactNode; className?: string }) {
  return (
    <form
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      {children}
    </form>
  );
}

/**
 * Log a contact on a bill (guide: "follow-up entry in under one minute" on a phone): how, with whom, what was said, the
 * stage (stay or one step forward; any for the MD), the next action and the next date. One column on a phone.
 */
export function ContactEntry({ billNo, stage, md }: { billNo: string; stage: Stage; md: boolean }) {
  const empty: ContactForm = { contactPerson: "", mode: "call", note: "", stageTo: stage, nextAction: "", nextDate: "" };
  const [f, setF] = useState(empty);
  const x = useAct();
  const set = (patch: Partial<ContactForm>) => setF((v) => ({ ...v, ...patch }));
  return (
    <Form onSubmit={() => x.run(async () => ({ error: await addContact(billNo, f), done: "Saved in the follow-up log." }))}>
      <Field label="How">
        <Select value={f.mode} onChange={(e) => set({ mode: e.target.value })}>
          {MODES.map((m) => (
            <option key={m} value={m}>
              {m[0].toUpperCase() + m.slice(1)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Who was met or called">
        <Input value={f.contactPerson} onChange={(e) => set({ contactPerson: e.target.value })} placeholder="Name, designation" />
      </Field>
      <Field label="Stage after this contact">
        <Select value={f.stageTo} onChange={(e) => set({ stageTo: e.target.value })}>
          {nextStages(stage, md).map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Next date">
        <Input type="date" value={f.nextDate} onChange={(e) => set({ nextDate: e.target.value })} />
      </Field>
      <div className="sm:col-span-2">
        <Field label="What was said">
          <Input value={f.note} onChange={(e) => set({ note: e.target.value })} required />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Next action">
          <Input value={f.nextAction} onChange={(e) => set({ nextAction: e.target.value })} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
        <Button type="submit" variant="primary" loading={x.pending}>
          Save contact
        </Button>
        <Said error={x.error} done={x.done} />
      </div>
    </Form>
  );
}

const OwnerSelect = ({ value, onChange, owners, blank }: { value: string; onChange: (v: string) => void; owners: Choice[]; blank: string }) => (
  <Select value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="">{blank}</option>
    {owners.map((o) => (
      <option key={o.id} value={o.id}>
        {o.label}
      </option>
    ))}
  </Select>
);

/** A bill's follow-up owner (directors and the MD). */
export function OwnerEntry({ billNo, ownerUserId, owners }: { billNo: string; ownerUserId: string | null; owners: Choice[] }) {
  const [to, setTo] = useState(ownerUserId ?? "");
  const x = useAct();
  return (
    <Form className="flex flex-wrap items-end gap-3" onSubmit={() => x.run(async () => ({ error: await changeOwner(billNo, to), done: "Owner saved." }))}>
      <Field label="Follow-up owner">
        <OwnerSelect value={to} onChange={setTo} owners={owners} blank="No owner" />
      </Field>
      <Button type="submit" loading={x.pending}>
        Save owner
      </Button>
      <Said error={x.error} done={x.done} />
    </Form>
  );
}

/** Give a project's open bills that have no owner to one owner. */
export function AssignProject({ projects, owners }: { projects: Choice[]; owners: Choice[] }) {
  const [projectId, setProject] = useState("");
  const [to, setTo] = useState("");
  const x = useAct();
  return (
    <Form className="flex flex-wrap items-end gap-3" onSubmit={() => x.run(() => assignProjectBills(projectId, to))}>
      <Field label="Project">
        <Select value={projectId} onChange={(e) => setProject(e.target.value)} required>
          <option value="">Choose a project</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Owner for its open bills without one">
        <OwnerSelect value={to} onChange={setTo} owners={owners} blank="Choose an owner" />
      </Field>
      <Button type="submit" loading={x.pending}>
        Assign
      </Button>
      <Said error={x.error} done={x.done} />
    </Form>
  );
}

/** A project's HOD (directors and the MD): the website user who may follow up its bills and gets its flags. */
export function HodEntry({ projects, owners }: { projects: (Choice & { hodUserId: string | null })[]; owners: Choice[] }) {
  const [projectId, setProject] = useState("");
  const [to, setTo] = useState("");
  const x = useAct();
  return (
    <Form className="flex flex-wrap items-end gap-3" onSubmit={() => x.run(async () => ({ error: await changeHod(projectId, to), done: "HOD saved." }))}>
      <Field label="Project">
        <Select
          value={projectId}
          onChange={(e) => {
            setProject(e.target.value);
            setTo(projects.find((p) => p.id === e.target.value)?.hodUserId ?? "");
          }}
          required
        >
          <option value="">Choose a project</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="HOD">
        <OwnerSelect value={to} onChange={setTo} owners={owners} blank="No HOD" />
      </Field>
      <Button type="submit" loading={x.pending}>
        Save HOD
      </Button>
      <Said error={x.error} done={x.done} />
    </Form>
  );
}

/** The MD runs the rule check now (the scheduled job does the same). */
export function CheckNow() {
  const x = useAct();
  return (
    <span className="flex flex-wrap items-center gap-3">
      <Said error={x.error} done={x.done} />
      <Button loading={x.pending} onClick={() => x.run(checkFlagsNow)}>
        Check the rules now
      </Button>
    </span>
  );
}

const ACT_LABEL: Record<FlagAct, string> = { remark: "Audit remark", waive: "Waive (MD)", reopen: "Take the waiver back (MD)" };

/** On one flag, by its number: an audit remark, the MD's waiver with its reason, or taking a waiver back. */
export function FlagEntry({ acts }: { acts: FlagAct[] }) {
  const [id, setId] = useState("");
  const [act, setAct] = useState<FlagAct>(acts[0]);
  const [note, setNote] = useState("");
  const x = useAct();
  return (
    <Form onSubmit={() => x.run(async () => ({ error: await actOnFlag(Number(id), act, note), done: "Saved and logged." }))}>
      <Field label="Flag no">
        <Input type="number" inputMode="numeric" min={1} value={id} onChange={(e) => setId(e.target.value)} required />
      </Field>
      <Field label="What">
        <Select value={act} onChange={(e) => setAct(e.target.value as FlagAct)}>
          {acts.map((a) => (
            <option key={a} value={a}>
              {ACT_LABEL[a]}
            </option>
          ))}
        </Select>
      </Field>
      <div className="sm:col-span-2">
        <Field label={act === "remark" ? "Remark" : "Reason"}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} required={act !== "reopen"} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
        <Button type="submit" variant="primary" loading={x.pending}>
          Save
        </Button>
        <Said error={x.error} done={x.done} />
      </div>
    </Form>
  );
}

export type RuleChoice = { code: string; rule: string; onFail: string; status: string; /** null = the rule has no threshold in days; "" = to confirm. */ days: string | null };

/** The MD changes a rule: saved as a new version. */
export function RuleEntry({ rules }: { rules: RuleChoice[] }) {
  const [r, setR] = useState<RuleChoice | null>(null);
  const x = useAct();
  const set = (patch: Partial<RuleChoice>) => setR((v) => (v ? { ...v, ...patch } : v));
  return (
    <Form onSubmit={() => r && x.run(async () => ({ error: await saveRule(r.code, { status: r.status, days: r.days ?? "", rule: r.rule, onFail: r.onFail }), done: `${r.code} saved as a new version.` }))}>
      <Field label="Rule">
        <Select value={r?.code ?? ""} onChange={(e) => setR(rules.find((v) => v.code === e.target.value) ?? null)} required>
          <option value="">Choose a rule</option>
          {rules.map((v) => (
            <option key={v.code} value={v.code}>
              {v.code}
            </option>
          ))}
        </Select>
      </Field>
      {r && (
        <>
          <Field label="Status">
            <Select value={r.status} onChange={(e) => set({ status: e.target.value })}>
              <option value="proposed">Proposed</option>
              <option value="approved">Approved</option>
              <option value="off">Off</option>
            </Select>
          </Field>
          {r.days !== null && (
            <Field label="Days (empty = to confirm)">
              <Input type="number" inputMode="numeric" min={1} max={3650} value={r.days} onChange={(e) => set({ days: e.target.value })} />
            </Field>
          )}
          <div className="sm:col-span-2 lg:col-span-4">
            <Field label="Rule, in the MD's words">
              <Input value={r.rule} onChange={(e) => set({ rule: e.target.value })} required />
            </Field>
          </div>
          <div className="sm:col-span-2 lg:col-span-4">
            <Field label="On fail">
              <Input value={r.onFail} onChange={(e) => set({ onFail: e.target.value })} required />
            </Field>
          </div>
        </>
      )}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
        <Button type="submit" variant="primary" loading={x.pending} disabled={!r}>
          Save rule
        </Button>
        <Said error={x.error} done={x.done} />
      </div>
    </Form>
  );
}

/** The daily reminder mail to owners: off until the admin switches it on. */
export function ReminderSwitch({ on }: { on: boolean }) {
  const x = useAct();
  return (
    <span className="flex flex-wrap items-center gap-3">
      <Button loading={x.pending} onClick={() => x.run(async () => ({ error: await setReminder(!on), done: on ? "Switched off." : "Switched on." }))}>
        {on ? "Switch the daily mail off" : "Switch the daily mail on"}
      </Button>
      <Said error={x.error} done={x.done} />
    </span>
  );
}
