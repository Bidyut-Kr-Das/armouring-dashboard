"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, Mail } from "lucide-react";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { Button } from "@/components/table/ui";
import { Button as FormButton } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import type { Row } from "@/lib/tables/shared";
import { EMD_MAIL_TEMPLATE, type EMD_MAIL_TYPE } from "./mail-template";
import { emdDraft, emdForMail, saveEmd, sendEmdMail } from "./actions";

type MailRow = NonNullable<Awaited<ReturnType<typeof emdForMail>>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#x27;" };
// The template only has plain {{field}} slots, so a regex fill stands in for Handlebars (as in the source).
const compileMail = (data: EMD_MAIL_TYPE) =>
  EMD_MAIL_TEMPLATE.replace(/{{(\w+)}}/g, (_, key: string) => String(data[key as keyof EMD_MAIL_TYPE] ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c]));
const ddmmyyyy = (d: Date) => `${String(d.getDate()).padStart(2, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${d.getFullYear()}`;
const mailDate = (value: string | null) => {
  if (!value) return "-";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : ddmmyyyy(d);
};

/** The source's buildMail: the release / return request for this EMD's bid guarantee. */
function buildMail(row: MailRow) {
  const tenderNumber = row.tenderNo || "-";
  return {
    subject: `Request for Release/Return of Bid Guarantee Submitted Against Tender No. ${tenderNumber}`,
    html: compileMail({
      employerName: row.customerName || "-",
      employerAddress: row.address || "-",
      tenderNumber,
      tenderDescription: row.remarks || `Tender ${tenderNumber}`,
      bgNumber: row.bgNo || "-",
      bgIssueDate: mailDate(row.bgDate),
      bankName: row.bankName || "-",
      bgAmount: row.bgAmtLocal || row.bgAmtFc || "-",
      bgValidityDate: mailDate(row.expiryDate || row.claimDate),
      tenderOutcome: row.reason || "-",
      companyName: "Laser Power & Infra Limited",
      date: ddmmyyyy(new Date()),
    }),
  };
}

const rowTitle = (r: Row) => String(r.bgNo || r.tenderNo || r.customerName || String(r.id).slice(0, 8));

// An email is always light, whatever the app's theme; sandboxed, no scripts.
const MailPreview = ({ html }: { html: string }) => (
  <iframe title="Email preview" srcDoc={html} sandbox="" className="min-h-80 w-full flex-1 rounded-md border border-line bg-white" />
);

/** Opened from a row: the draft built from the row as it is now; Confirm and send goes to n8n. */
function SendMailSheet({ id, title, onClose }: { id: string; title: string; onClose: () => void }) {
  const router = useRouter();
  const [row, setRow] = useState<MailRow | null | undefined>(undefined);
  const [subject, setSubject] = useState("");
  const [html, setHtml] = useState("");
  const [preview, setPreview] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    emdForMail(id).then((r) => {
      setRow(r);
      if (r) {
        const m = buildMail(r);
        setSubject(m.subject);
        setHtml(m.html);
      }
    });
  }, [id]);
  const to = (row?.contactEmailId ?? "").trim();
  const invalid = to.split(",").map((s) => s.trim()).filter(Boolean).filter((e) => !EMAIL.test(e));
  const send = async () => {
    setSending(true);
    const why = await sendEmdMail(id, { to, subject, html }).catch(() => "Could not send. Try again.");
    setSending(false);
    setError(why);
    if (!why) {
      onClose();
      router.refresh();
    }
  };
  return (
    <Sheet open onClose={onClose} title={`Send email · ${title}`} width="56rem">
      {row === undefined ? (
        <p className="text-ink-2">Loading the record…</p>
      ) : row === null ? (
        <p className="text-critical">This record is no longer there.</p>
      ) : (
        <div className="flex h-full min-h-0 flex-col gap-3">
          <p className="text-ink-2">
            Reason: <span className="text-ink">{row.reason || "–"}</span>
          </p>
          <Field label="To (from Contact email)" error={!to ? "No contact email for this record. Add it in the Contact email column." : invalid.length ? `Invalid email: ${invalid.join(", ")}` : undefined}>
            <Input readOnly value={to} />
          </Field>
          <Field label="Subject">
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
          </Field>
          <div className="flex items-center justify-between">
            <span className="text-label font-medium text-ink-2">Body {preview ? "(preview)" : "(HTML)"}</span>
            <Button size="sm" variant="ghost" onClick={() => setPreview((p) => !p)}>
              {preview ? "Edit HTML" : "Show preview"}
            </Button>
          </div>
          {preview ? (
            <MailPreview html={html} />
          ) : (
            <textarea aria-label="Body HTML" className="min-h-80 flex-1 resize-none rounded-md border border-line bg-surface p-2 font-mono text-xs" value={html} onChange={(e) => setHtml(e.target.value)} />
          )}
          {error && <p role="alert" className="text-critical">{error}</p>}
          <div className="flex justify-end gap-2">
            <FormButton variant="quiet" disabled={sending} onClick={onClose}>Cancel</FormButton>
            <FormButton variant="primary" loading={sending} disabled={!to || invalid.length > 0 || !subject || !row.reason} onClick={send}>
              <Mail className="size-4" aria-hidden /> Confirm and send
            </FormButton>
          </div>
        </div>
      )}
    </Sheet>
  );
}

function DraftSheet({ id, title, onClose }: { id: string; title: string; onClose: () => void }) {
  const [html, setHtml] = useState<string | null | undefined>(undefined);
  useEffect(() => void emdDraft(id).then(setHtml), [id]);
  return (
    <Sheet open onClose={onClose} title={`Email draft · ${title}`} width="56rem">
      <div className="flex h-full min-h-0 flex-col">
        {html === undefined ? <p className="text-ink-2">Loading the draft…</p> : html?.trim() ? <MailPreview html={html} /> : <p className="text-ink-2">No draft kept.</p>}
      </div>
    </Sheet>
  );
}

/**
 * The EMD tracker (the source's components/v2/emd): the shared table over emd_merged; who may change the tender desk edits the
 * source's editable columns in the rows, views the kept draft and sends the release request (n8n, N8N_EMD_WEBHOOK_URL).
 */
export function EmdTable({ props, mayWrite }: { props: ServerDataTableProps; mayWrite: boolean }) {
  const [open, setOpen] = useState<{ kind: "send" | "draft"; id: string; title: string } | null>(null);
  return (
    <>
      <ServerDataTable
        {...props}
        edit={mayWrite ? { key: "id", save: saveEmd, refresh: ["status", "reason"] } : undefined}
        cells={{
          hasDraft: (r) =>
            r.hasDraft ? (
              <Button size="sm" icon={<Eye className="size-3.5" aria-hidden />} onClick={() => setOpen({ kind: "draft", id: String(r.id), title: rowTitle(r) })}>
                View
              </Button>
            ) : (
              <span className="text-ink-3">No draft</span>
            ),
        }}
        rowActions={
          mayWrite
            ? {
                header: "Email",
                width: 150,
                cell: (r) => (
                  <Button size="sm" variant="primary" icon={<Mail className="size-3.5" aria-hidden />} disabled={!r.reason} title={r.reason ? undefined : "Choose the tender conclusion reason first"}
                    onClick={() => setOpen({ kind: "send", id: String(r.id), title: rowTitle(r) })}>
                    Send email
                  </Button>
                ),
              }
            : undefined
        }
      />
      {open?.kind === "send" && <SendMailSheet id={open.id} title={open.title} onClose={() => setOpen(null)} />}
      {open?.kind === "draft" && <DraftSheet id={open.id} title={open.title} onClose={() => setOpen(null)} />}
    </>
  );
}
