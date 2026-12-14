"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { reopenEntry, saveReason, type ReasonInput } from "./actions";

const Msg = ({ m }: { m: { ok: boolean; text: string } | null }) =>
  m && (
    <span role={m.ok ? "status" : "alert"} className={`text-label ${m.ok ? "text-good" : "text-critical"}`}>
      {m.text}
    </span>
  );

/** Reason (fixed list) + remark + Save for one line that needs a reason. */
export function ReasonForm({ line, reasons, other, initial, locked }: { line: Omit<ReasonInput, "reason" | "remark">; reasons: string[]; other: string; initial: { reason: string; remark: string } | null; locked: boolean }) {
  const [reason, setReason] = useState(initial?.reason ?? "");
  const [remark, setRemark] = useState(initial?.remark ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, go] = useTransition();
  return (
    <form
      className="mt-2 grid gap-2 sm:grid-cols-[minmax(12rem,1fr)_2fr_auto] sm:items-center"
      onSubmit={(e) => {
        e.preventDefault();
        go(async () => {
          const why = await saveReason({ ...line, reason, remark });
          setMsg(why ? { ok: false, text: why } : { ok: true, text: "Saved." });
        });
      }}
    >
      <Select aria-label="Reason" value={reason} onChange={(e) => (setMsg(null), setReason(e.target.value))} required disabled={locked}>
        <option value="">Reason…</option>
        {reasons.map((r) => (
          <option key={r} value={r}>
            {r}
          </option>
        ))}
      </Select>
      <Input aria-label="Remark" value={remark} onChange={(e) => (setMsg(null), setRemark(e.target.value))} maxLength={300} placeholder={reason === other ? "Remark (required for Other)" : "Remark"} required={reason === other} disabled={locked} />
      <div className="flex items-center gap-2">
        <Button type="submit" variant="primary" loading={pending} disabled={locked}>
          Save
        </Button>
        <Msg m={msg} />
      </div>
    </form>
  );
}

/** Section head / MD: reopen entry for the date · shift after the limit (logged). */
export function ReopenForm({ day, shift, machines }: { day: string; shift: "D" | "N"; machines: string[] }) {
  const [machine, setMachine] = useState("*");
  const [hours, setHours] = useState("2");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, go] = useTransition();
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        go(async () => {
          const why = await reopenEntry({ day, shift, machine, hours: Number(hours), note });
          setMsg(why ? { ok: false, text: why } : { ok: true, text: "Reopened." });
        });
      }}
    >
      <Select aria-label="Machine" value={machine} onChange={(e) => setMachine(e.target.value)}>
        <option value="*">All machines</option>
        {machines.map((m) => (
          <option key={m}>{m}</option>
        ))}
      </Select>
      <Input aria-label="Hours" type="number" min={1} max={48} value={hours} onChange={(e) => setHours(e.target.value)} className="w-20" />
      <span className="text-label text-ink-2">hours</span>
      <Input aria-label="Note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="Note" />
      <Button type="submit" loading={pending}>
        Reopen entry
      </Button>
      <Msg m={msg} />
    </form>
  );
}
