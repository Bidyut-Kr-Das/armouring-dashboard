"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { saveEscalationMatrix, type MatrixForm } from "./actions";

/** A user the admin can link a level to; `whatsapp`: a mobile number is saved on the user (the number itself stays on the users page). */
export type MatrixUser = { id: string; label: string; email: string; whatsapp: boolean };

/** The escalation matrix: per level its name, its days after the PO due date, and the user it is linked to. */
export function MatrixEditor({ start, users }: { start: MatrixForm; users: MatrixUser[] }) {
  const [f, setF] = useState(start);
  const [said, setSaid] = useState<{ error?: string; done?: string }>({});
  const [pending, go] = useTransition();
  const set = (patch: Partial<MatrixForm>) => (setF((x) => ({ ...x, ...patch })), setSaid({}));
  const level = (nth: string, to: "to1" | "to2", days: "days1" | "days2", user: "user1" | "user2") => {
    const u = users.find((x) => x.id === f[user]);
    return (
      <>
        <Field label={`${nth} escalation: to`}>
          <Input value={f[to]} onChange={(e) => set({ [to]: e.target.value })} required />
        </Field>
        <Field label="… days after the PO due date">
          <Input type="number" min="0" step="1" value={f[days]} onChange={(e) => set({ [days]: e.target.value })} required />
        </Field>
        <Field label="… linked user">
          <Select value={f[user]} onChange={(e) => set({ [user]: e.target.value })} className="w-full">
            <option value="">Not linked</option>
            {users.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </Select>
        </Field>
        <p className="self-end pb-1.5 text-label text-ink-2">{u ? `Mail ${u.email} · ${u.whatsapp ? "WhatsApp number saved" : "no WhatsApp number on this user"}` : "No user linked: nothing can be sent to this level"}</p>
      </>
    );
  };
  return (
    <form
      className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      onSubmit={(e) => {
        e.preventDefault();
        go(async () => {
          const why = await saveEscalationMatrix(f);
          setSaid(why ? { error: why } : { done: "Saved." });
        });
      }}
    >
      {level("First", "to1", "days1", "user1")}
      {level("Second", "to2", "days2", "user2")}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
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
  );
}
