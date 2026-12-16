"use client";

// laser-tender components/TenderDetailSheet.tsx:156-276 "Editable Fields" (same autosave: blur / Enter, Escape restores)
// and app/page.tsx:476-510 "Allocate tender".
import { useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/panel";
import { Field, Input, Select } from "@/components/ui/field";
import { EditPencil } from "@/components/table/ui";
import { allocateTendersAction, editEnquiry, refreshEnquiriesAction } from "./actions";

export type Editable = {
  docketNumber: string;
  allocatedTo: string | null;
  status: string | null;
  contactNo: string | null;
  emailId: string | null;
  emailSubjectLine: string | null;
  reverseAuction: string | null;
  lostStillScope: string | null;
  contractNo: string | null;
};

const textarea = "min-h-20 w-full rounded-control border border-line bg-surface px-3 py-2 text-body text-ink hover:border-ink-3 disabled:opacity-50";

/** A toggle pair (Yes / No, Lost / Still Scope): clicking the set one clears it (TenderDetailSheet.tsx:241-273). */
function Toggle({ value, options, disabled, onPick }: { value: string | null; options: string[]; disabled: boolean; onPick: (v: string | null) => void }) {
  return (
    <div className="flex gap-2">
      {options.map((o) => (
        <Button key={o} variant={value === o ? "primary" : "secondary"} aria-pressed={value === o} disabled={disabled} onClick={() => onPick(value === o ? null : o)}>
          {o === "yes" ? "Yes" : o === "no" ? "No" : o}
        </Button>
      ))}
    </div>
  );
}

/** A field shown read-only: its label with the pencil that opens it (user, 15-Dec-26), then the value or the open editor. */
function Shown({ label, pencil, children }: { label: string; pencil?: () => void; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 text-label font-medium text-ink-2">
      <span className="flex items-center gap-1">
        {label}
        {pencil && <EditPencil label={label} onClick={pencil} />}
      </span>
      {children}
    </div>
  );
}

const plain = (v: string | null) => (v ? <span className="whitespace-pre-wrap wrap-break-word font-normal text-body text-ink">{v}</span> : <span className="font-normal text-ink-3">–</span>);

/** `save`: the WhatsApp follow-up form's own action (app/enquiry/followup); with it only Status, Reverse Auction and Lost / Still Scope are shown. */
export function EditableFields({ row, options, canEdit, save: saveWith }: { row: Editable; options: string[]; canEdit: boolean; save?: typeof editEnquiry }) {
  const [saved, setSaved] = useState(row);
  const [draft, setDraft] = useState(row);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // The one field opened by its pencil; the others are read-only.
  const [open, setOpen] = useState<keyof Editable | null>(null);

  async function save(field: keyof Editable, value: string | null) {
    const before = saved[field];
    if ((value || null) === (before || null)) return;
    setBusy(field);
    setError(null);
    setNote(null);
    const r = await (saveWith ?? editEnquiry)(row.docketNumber, field, value).catch(() => ({ success: false, error: "Could not save. Try again." }) as const);
    setBusy(null);
    if (!r.success) {
      setError(r.error ?? "Could not save the change.");
      setDraft((d) => ({ ...d, [field]: before }));
      return;
    }
    setSaved((s) => ({ ...s, [field]: value || null }));
    setDraft((d) => ({ ...d, [field]: value || null }));
    if ("updatedDocketNumbers" in r && r.updatedDocketNumbers?.length) setNote(`Also allocated the same party's ${r.updatedDocketNumbers.length} other docket(s): ${r.updatedDocketNumbers.join(", ")}`);
  }

  const off = !canEdit;
  const pencil = (f: keyof Editable) => (off || open === f ? undefined : () => setOpen(f));
  const saving = (f: string) => (busy === f ? " (saving…)" : "");
  const text = (field: "status" | "contactNo" | "emailId" | "emailSubjectLine", label: string, multi: boolean) => {
    const props = {
      value: draft[field] ?? "",
      disabled: off || busy === field,
      placeholder: "–",
      onChange: (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [field]: e.target.value })),
      autoFocus: true,
      onBlur: () => (setOpen(null), save(field, draft[field] || null)),
      onKeyDown: (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        if (e.key === "Enter" && (!multi || e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          e.currentTarget.blur();
        }
        if (e.key === "Escape") {
          setDraft((d) => ({ ...d, [field]: saved[field] }));
          e.currentTarget.blur();
        }
      },
    };
    if (open !== field) return <Shown label={`${label}${saving(field)}`} pencil={pencil(field)}>{plain(draft[field])}</Shown>;
    return <Field label={`${label}${saving(field)}`}>{multi ? <textarea {...props} rows={3} className={textarea} /> : <Input {...props} />}</Field>;
  };
  const awarded = !!row.contractNo && row.contractNo.trim() !== "";

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {!saveWith && open !== "allocatedTo" && (
        <Shown label={`Allocated To${saving("allocatedTo")}`} pencil={saved.allocatedTo ? undefined : pencil("allocatedTo")}>
          {plain(saved.allocatedTo)}
        </Shown>
      )}
      {!saveWith && open === "allocatedTo" && <Field label={`Allocated To${saving("allocatedTo")}`}>
        <Select
          autoFocus
          value={saved.allocatedTo ?? ""}
          disabled={off || !!saved.allocatedTo || busy === "allocatedTo"}
          title={saved.allocatedTo ? "Assignment is permanent" : "Select an assignee"}
          onBlur={() => setOpen(null)}
          onKeyDown={(e) => e.key === "Escape" && setOpen(null)}
          onChange={(e) => e.target.value && (setOpen(null), save("allocatedTo", e.target.value))}
        >
          <option value="">Select assignee</option>
          {saved.allocatedTo && !options.includes(saved.allocatedTo) && <option value={saved.allocatedTo}>{saved.allocatedTo}</option>}
          {options.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </Select>
      </Field>}
      {!saveWith && text("contactNo", "Contact No", false)}
      {text("status", "Status", true)}
      {!saveWith && text("emailSubjectLine", "Email Subject Line", true)}
      {!saveWith && text("emailId", "Email Id", false)}
      <Shown label={`Reverse Auction${saving("reverseAuction")}`} pencil={pencil("reverseAuction")}>
        <Toggle value={saved.reverseAuction} options={["yes", "no"]} disabled={open !== "reverseAuction" || busy === "reverseAuction"} onPick={(v) => (setOpen(null), save("reverseAuction", v))} />
      </Shown>
      <Shown label={`Lost / Still Scope${saving("lostStillScope")}`} pencil={awarded ? undefined : pencil("lostStillScope")}>
        {awarded ? (
          <span className="flex flex-col gap-1">
            <span>
              <Badge tone="good">Awarded</Badge>
            </span>
            <span className="font-normal text-caption">Contract exists – status is Awarded</span>
          </span>
        ) : (
          <Toggle value={saved.lostStillScope} options={["Lost", "Still Scope"]} disabled={open !== "lostStillScope" || busy === "lostStillScope"} onPick={(v) => (setOpen(null), save("lostStillScope", v))} />
        )}
      </Shown>
      {(error || note || off) && (
        <p role={error ? "alert" : undefined} className={`sm:col-span-2 text-label ${error ? "text-critical" : "text-ink-2"}`}>
          {error ?? note ?? "View only: changing these needs an enquiry or tender role (ask the admin)."}
        </p>
      )}
    </div>
  );
}

/** laser-tender app/page.tsx:465-480,1186-1192 "Refresh Data": reads Smartsheet now; the counts or the reason stay beside the button, the list reloads. */
export function RefreshButton() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <span className="flex items-center gap-2">
      {msg && (
        <span role={msg.ok ? "status" : "alert"} className={`max-w-md text-label ${msg.ok ? "text-ink-2" : "text-critical"}`}>
          {msg.text}
        </span>
      )}
      <Button
        loading={pending}
        onClick={() =>
          start(async () => {
            const r = await refreshEnquiriesAction().catch(() => ({ success: false, text: "Could not refresh. Try again." }));
            setMsg({ ok: r.success, text: r.text });
          })
        }
      >
        {pending ? "Refreshing…" : "Refresh data"}
      </Button>
    </span>
  );
}

/** laser-tender app/page.tsx:476-510: round-robin allocation of the unallocated dockets, then a summary per category. */
export function AllocateButton() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="flex items-center gap-2">
      {msg && <span className="max-w-md text-label text-ink-2">{msg}</span>}
      <Button
        variant="primary"
        loading={pending}
        onClick={() =>
          start(async () => {
            const r = await allocateTendersAction();
            if (!r.success) return setMsg(r.error ?? "Failed to allocate tenders.");
            const summary = Object.entries(r.allocationSummary ?? {})
              .map(([category, { total: _total, skipped, ...people }]) => `${category}: ${Object.entries(people).map(([n, c]) => `${n} ${c}`).join(", ")}${skipped ? ` (${skipped} skipped)` : ""}`)
              .join(" · ");
            setMsg(`Allocated ${r.updatedCount ?? 0} tenders. ${summary}`);
          })
        }
      >
        Allocate tender
      </Button>
    </span>
  );
}

/** A button that runs one server job (Cost pending, Compare costings) and shows its one-line result. */
/** `reload`: the page is loaded again once the job has finished, so its table shows the fresh copy (logistics "Refresh and sync", 16-Dec-26). */
export function JobButton({ label, busy, run, reload }: { label: string; busy: string; run: () => Promise<{ success: boolean; text: string }>; reload?: boolean }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <span className="flex items-center gap-2">
      {msg && (
        <span role={msg.ok ? "status" : "alert"} className={`max-w-md text-label ${msg.ok ? "text-ink-2" : "text-critical"}`}>
          {msg.text}
        </span>
      )}
      <Button
        loading={pending}
        onClick={() =>
          start(async () => {
            const r = await run().catch(() => ({ success: false, text: "Could not finish. Try again." }));
            setMsg({ ok: r.success, text: r.text });
            if (reload) setTimeout(() => window.location.reload(), 1500);
          })
        }
      >
        {pending ? busy : label}
      </Button>
    </span>
  );
}
