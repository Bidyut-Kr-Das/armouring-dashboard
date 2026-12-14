"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { saveAccess } from "./actions";

/** Give a person his / her parts by email ID (no part ticked = removed from the list). */
export function AccessForm({ parts }: { parts: { key: string; name: string }[] }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [machines, setMachines] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, go] = useTransition();
  const all = picked.includes("*");
  const toggle = (k: string) => (setMsg(null), setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k])));
  return (
    <form
      className="mt-4 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        go(async () => {
          const why = await saveAccess({ email, name, note, parts: picked, pvaMachines: machines.split(",") });
          setMsg(why ? { ok: false, text: why } : { ok: true, text: `Saved for ${email.trim().toLowerCase()}.` });
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Email ID (login)">
          <Input type="email" value={email} onChange={(e) => (setMsg(null), setEmail(e.target.value))} required />
        </Field>
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="blank = keep" />
        </Field>
        <Field label="Note">
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
        </Field>
      </div>
      <Field label="Plan vs Actual – machines this person enters reasons for (comma separated names or name starts, e.g. Extruder, Laying 5; * = all machines, section head; blank = none)">
        <Input value={machines} onChange={(e) => (setMsg(null), setMachines(e.target.value))} placeholder="e.g. Extruder, Laying 5, Laying 7, Armouring 5" />
      </Field>
      <fieldset className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="mb-1 text-label font-semibold">Parts (no part and no machine = remove from the list)</legend>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={all} onChange={() => toggle("*")} /> All parts
        </label>
        {parts.map((p) => (
          <label key={p.key} className="flex items-center gap-2">
            <input type="checkbox" checked={all || picked.includes(p.key)} disabled={all} onChange={() => toggle(p.key)} /> {p.name}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" loading={pending}>
          Save access
        </Button>
        {msg && (
          <span role={msg.ok ? "status" : "alert"} className={`text-label ${msg.ok ? "text-good" : "text-critical"}`}>
            {msg.text}
          </span>
        )}
      </div>
    </form>
  );
}
