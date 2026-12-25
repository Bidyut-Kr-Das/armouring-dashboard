"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Eye, FileText, FileUp, Plus } from "lucide-react";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DateInput, showDay } from "@/components/ui/calendar";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { dateTime } from "@/lib/format";
import { infoText, OPEN_STATUSES, today } from "@/lib/legal/rules";
import type { CardForm, CardView } from "@/lib/legal/store";
import { closeCard, decideCard, readCard, saveCard, setInfo } from "./actions";
import { Area, Notes, Problem, RemindMe, Said, Section, useAct, useRowOpen } from "./_parts";

/** The window event a click on a row sends (ServerDataTable rowEvent). */
const ROW = "legal-card";

type Choice = { id: string; name: string };
export type Rights = { write: boolean; approve: boolean };

const blank = (subjectId: string): CardForm => ({ subjectId, title: "", due: "", status: OPEN_STATUSES[0], mdAction: "", managerAction: "", latest: "", why: "", info: "" });
const formOf = (c: CardView): CardForm => ({
  subjectId: c.subjectId, title: c.title, due: c.due ?? "", status: c.status, mdAction: c.mdAction ?? "", managerAction: c.managerAction ?? "", latest: c.latest ?? "", why: c.why ?? "", info: infoText(c.info),
});

function EditCard({ id, start, subjects, approver, onSaved, onCancel }: { id: string | null; start: CardForm; subjects: Choice[]; approver: boolean; onSaved: () => void; onCancel: () => void }) {
  const [f, setF] = useState(start);
  const x = useAct(onSaved);
  const set = (k: keyof CardForm) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        x.run(() => saveCard(id, f));
      }}
    >
      {!id && !approver && <p className="text-label text-ink-2">A new card waits for the MD&apos;s approval.</p>}
      <Field label="Action">
        <Input value={f.title} maxLength={300} required onChange={(e) => set("title")(e.target.value)} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Subject">
          <Select value={f.subjectId} required onChange={(e) => set("subjectId")(e.target.value)}>
            <option value="">Choose a subject</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Status">
          <Select value={f.status} onChange={(e) => set("status")(e.target.value)}>
            {OPEN_STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="flex flex-col gap-1.5 text-label font-medium text-ink-2">
        Deadline
        <DateInput label="Deadline" value={f.due} onChange={set("due")} />
      </div>
      <Area label="MD's action" value={f.mdAction} onChange={set("mdAction")} />
      <Area label="Manager will" value={f.managerAction} onChange={set("managerAction")} />
      <Area label="Info needed: one per line, as what | from whom" value={f.info} onChange={set("info")} placeholder="Certified copy of the order | Name" />
      <Area label="Latest position" value={f.latest} onChange={set("latest")} />
      <Area label="Why" value={f.why} onChange={set("why")} rows={2} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary" loading={x.pending}>
          Save card
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
      <Problem>{x.error}</Problem>
    </form>
  );
}

const link = "press inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-accent-ink hover:underline";
/** A stored "<drive link>#<file name>". */
const fileOf = (v: string, i: number) => {
  const [url, name] = v.includes("#") ? [v.slice(0, v.indexOf("#")), v.slice(v.indexOf("#") + 1)] : [v, `File ${i + 1}`];
  const id = url.match(/[?&]id=([\w-]+)/)?.[1];
  return { url, name, down: id ? `https://drive.google.com/uc?export=download&id=${id}` : url };
};

function Files({ card, mayWrite, reload }: { card: CardView; mayWrite: boolean; reload: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    const body = new FormData();
    for (const f of list) body.append("files", f);
    try {
      const res = await fetch(`/api/legal/files?card=${card.id}`, { method: "POST", body });
      const out = (await res.json().catch(() => ({}))) as { error?: string };
      setError(res.ok ? null : (out.error ?? `Upload failed (${res.status}). Try again.`));
      if (res.ok) reload();
    } catch {
      setError("Network error. Try again.");
    }
    setBusy(false);
  };
  return (
    <Section title="Files">
      {card.attachments.length ? (
        <ul>
          {card.attachments.map(fileOf).map((f, i) => (
            <li key={`${f.url}:${i}`} className="flex items-center gap-2 border-b border-line py-2 last:border-b-0">
              <FileText className="size-4 shrink-0 text-ink-3" aria-hidden />
              <span className="min-w-0 flex-1 truncate" title={f.name}>
                {f.name}
              </span>
              <a href={f.url} target="_blank" rel="noopener noreferrer" className={link} aria-label={`View ${f.name} (new tab)`}>
                <Eye className="size-3.5" aria-hidden />
                View
              </a>
              <a href={f.down} target="_blank" rel="noopener noreferrer" className={link} aria-label={`Download ${f.name}`}>
                <Download className="size-3.5" aria-hidden />
                Download
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-label text-ink-3">No files yet.</p>
      )}
      {mayWrite && (
        <>
          <input ref={input} type="file" multiple className="sr-only" tabIndex={-1} aria-label="Choose files" onChange={(e) => { void send(e.target.files); e.target.value = ""; }} />
          <Button loading={busy} onClick={() => input.current?.click()}>
            <FileUp className="size-4" aria-hidden />
            Add files
          </Button>
          <Problem>{error}</Problem>
        </>
      )}
    </Section>
  );
}

function Close({ card, reload }: { card: CardView; reload: () => void }) {
  const [open, setOpen] = useState(false);
  const [proof, setProof] = useState(card.proof ?? "");
  const x = useAct(reload);
  if (card.status === "Done")
    return (
      <div className="space-y-2">
        <Button loading={x.pending} onClick={() => x.run(() => closeCard(card.id, null))}>
          Reopen this card
        </Button>
        <Problem>{x.error}</Problem>
      </div>
    );
  if (!open) return <Button onClick={() => setOpen(true)}>Close with proof</Button>;
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        x.run(() => closeCard(card.id, proof));
      }}
    >
      <Area label="Proof: an order, a filing number, a mail or a link" value={proof} onChange={setProof} rows={2} required />
      <div className="flex gap-2">
        <Button type="submit" variant="primary" loading={x.pending}>
          Mark done
        </Button>
        <Button onClick={() => setOpen(false)}>Cancel</Button>
      </div>
      <Problem>{x.error}</Problem>
    </form>
  );
}

/** One paper the card waits for. The tick shows at once and goes back, with the reason, when it was not saved. */
function Info({ item: i, locked, reload }: { item: CardView["info"][number]; locked: boolean; reload: () => void }) {
  const [got, setGot] = useState(i.got);
  const x = useAct(reload);
  return (
    <div>
      <Checkbox
        checked={got}
        disabled={locked || x.pending}
        onChange={(e) => {
          const next = e.target.checked;
          setGot(next);
          x.run(async () => {
            const why = await setInfo(i.id, next).catch(() => "Could not save. Try again.");
            if (why) setGot(i.got);
            return why;
          });
        }}
        label={
          <span className={got ? "text-ink-3 line-through" : ""}>
            {i.what}
            {i.fromWhom && <span className="text-ink-2"> (from {i.fromWhom})</span>}
          </span>
        }
      />
      <Problem>{x.error}</Problem>
    </div>
  );
}

function CardBody({ card: c, rights, reload, onEdit }: { card: CardView; rights: Rights; reload: () => void; onEdit: () => void }) {
  const x = useAct(reload);
  const [sure, setSure] = useState(false);
  const live = c.status !== "Done" && !c.dropped;
  return (
    <>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          <Badge tone="neutral">{c.subject}</Badge>
          <Badge tone={c.status === "Done" ? "good" : "accent"}>{c.dropped ? "Rejected" : c.status}</Badge>
          {c.due && <Badge tone={live && c.due < today() ? "critical" : "neutral"}>{live && c.due < today() ? "Overdue, was" : "Deadline"} {showDay(c.due)}</Badge>}
          {c.needsApproval && <Badge tone="butter">Needs approval</Badge>}
        </div>
        {c.needsApproval && rights.approve && (
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" loading={x.pending} onClick={() => x.run(() => decideCard(c.id, true))}>
              Approve
            </Button>
            <Button disabled={x.pending} onClick={() => (sure ? x.run(() => decideCard(c.id, false)) : setSure(true))}>
              {sure ? "Tap again to reject" : "Reject"}
            </Button>
          </div>
        )}
        <Problem>{x.error}</Problem>
      </div>
      <Said label="MD's action">{c.mdAction}</Said>
      <Said label="Manager will">{c.managerAction}</Said>
      {c.why && <Said label="Why">{c.why}</Said>}
      <Said label="Latest position">{c.latest}</Said>
      {c.status === "Done" && <Said label="Proof">{c.proof}</Said>}
      {c.approved && (
        <p className="num text-caption text-ink-3">
          Approved by {c.approved.by}, {dateTime(new Date(c.approved.at))}
        </p>
      )}
      <Section title="Info needed">
        {c.info.length ? (
          c.info.map((i) => (
            <Info key={`${i.id}:${i.got}`} item={i} locked={!rights.write || !live} reload={reload} />
          ))
        ) : (
          <p className="text-label text-ink-3">Nothing needed.</p>
        )}
      </Section>
      <div className="flex flex-wrap items-start gap-2">
        <RemindMe subject={c.subject} due={c.due} path={`/legal/cards?card=${c.id}`} />
        {rights.write && live && <Button onClick={onEdit}>Edit card</Button>}
        {rights.write && !c.dropped && <Close key={c.status} card={c} reload={reload} />}
      </div>
      <Notes on={{ card: c.id }} notes={c.notes} mayWrite={rights.write} reload={reload} />
      <Files card={c} mayWrite={rights.write} reload={reload} />
    </>
  );
}

/** The action cards; a click on a row (or ?card= in the address) opens the card in a side sheet, where everything is done. */
export function CardsTable({ props, subjects, rights, subjectId, openCard }: { props: ServerDataTableProps; subjects: Choice[]; rights: Rights; /** The subject the list is on: a new card starts with it. */ subjectId: string; openCard: string | null }) {
  // undefined = closed, null = a new card, else the card's id
  const [id, setId] = useState<string | null | undefined>(openCard ?? undefined);
  const [card, setCard] = useState<CardView | "gone" | null>(null);
  const [edit, setEdit] = useState(false);
  const at = useRef(id);
  const load = useCallback(async (want: string) => {
    const c = await readCard(want).catch(() => null);
    if (at.current === want) setCard(c ?? "gone"); // a later open wins
  }, []);
  const open = (next: string | null | undefined) => {
    at.current = next;
    setId(next);
    setCard(null);
    setEdit(false);
    if (next) void load(next);
  };
  useEffect(() => {
    if (openCard) void load(openCard);
  }, [openCard, load]);
  useRowOpen(ROW, open);
  const shown = card && card !== "gone" ? card : null;
  return (
    <>
      {rights.write && (
        <div>
          <Button variant="primary" onClick={() => open(null)}>
            <Plus className="size-4" aria-hidden />
            New action card
          </Button>
        </div>
      )}
      <ServerDataTable {...props} rowEvent={ROW} />
      <Sheet open={id !== undefined} onClose={() => open(undefined)} title={id === null ? "New action card" : (shown?.title ?? "Action card")} width="40rem">
        {id === null ? (
          <EditCard id={null} start={blank(subjectId)} subjects={subjects} approver={rights.approve} onSaved={() => open(undefined)} onCancel={() => open(undefined)} />
        ) : card === "gone" ? (
          <p className="text-label text-ink-2">This card is not there, or you may not open it.</p>
        ) : !shown ? (
          <p className="text-label text-ink-3">Loading the card...</p>
        ) : edit ? (
          <EditCard
            id={shown.id}
            start={formOf(shown)}
            subjects={subjects}
            approver={rights.approve}
            onSaved={() => {
              setEdit(false);
              void load(shown.id);
            }}
            onCancel={() => setEdit(false)}
          />
        ) : (
          <CardBody key={shown.id} card={shown} rights={rights} reload={() => void load(shown.id)} onEdit={() => setEdit(true)} />
        )}
      </Sheet>
    </>
  );
}
