import { connection } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FlowPage } from "@/components/flow/page";
import { buttonClass } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Badge, Panel } from "@/components/ui/panel";
import { can } from "@/lib/access/roles";
import { db } from "@/lib/db";
import { readRow, ready } from "@/lib/marketing/read";
import { REGISTERS, type Values } from "@/lib/marketing/registers";
import { daysLeft, dueBand, istToday } from "@/lib/marketing/rules";
import { DECISION_STAGES, gmailLink, PRE_BID_STAGES, TRANSITIONS, type Stage } from "@/lib/marketing/stages";
import { readRules } from "@/lib/marketing/write";
import { prismaDb } from "@/lib/tender/sql";
import { requireFlowUser } from "../../../flow/_auth";
import { FlowFrame } from "../../../flow/_frame";
import { attachCertificateAction, proposeBidAction, transitionAction } from "../../actions";
import { MarketingTable, Notice, one, type Search } from "../../_parts";

export const metadata = { title: "Marketing · Tender" };
export const instant = false;

const show = (v: unknown) => (v == null || v === "" ? "–" : typeof v === "boolean" ? (v ? "Yes" : "No") : Array.isArray(v) ? v.join(", ") : String(v));
const TONE = { Red: "critical", Amber: "warning", OK: "good" } as const;
const EXTRACTION = [["emd_payment_mode", "EMD payment mode"], ["documents_required", "Documents required"], ["special_conditions", "Special conditions"], ["raw_summary", "Summary"], ["extracted_at", "Extracted at"], ["extractor_version", "Extractor version"]] as const;

function Facts({ rows }: { rows: [string, unknown][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-2 lg:grid-cols-4">
      {rows.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-label text-ink-2">{k}</dt>
          <dd className="break-words text-body">{typeof v === "string" && /^https?:\/\//.test(v) ? <a href={v} target="_blank" rel="noopener noreferrer" className="text-accent-ink hover:underline">Open ↗</a> : show(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * One tender (Developer Guide §10): summary with the AI extraction, the stage and its allowed moves (§4), the bid
 * proposal, the certificates going with the bid (R7), submission and result with the frozen snapshot beside the
 * current figures (R4), and the history with the mails that moved it (R6, R8). QR lines and costing checks: phases 2, 3.
 */
export default async function TenderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Search }) {
  await connection();
  const { id } = await params;
  const path = `/marketing/tenders/${id}`;
  const user = await requireFlowUser(path);
  const d = prismaDb(db);
  if (!/^\d+$/.test(id) || !(await ready(d, "mkt_tender"))) notFound();
  const t = await readRow(d, "mkt_tender", "id", id);
  if (!t) notFound();
  const sp = await searchParams;
  const may = can(user, "edit.tender");
  const stage = t.stage as Stage;
  const rules = await readRules(d);
  const left = PRE_BID_STAGES.includes(stage) ? daysLeft(t.last_submission_date as string | null, istToday()) : null;
  const band = dueBand(left, rules);
  const moves = TRANSITIONS[stage].filter((s) => !DECISION_STAGES.includes(s));
  const decisions = (await d.query("SELECT proposal, reason, proposed_by, decision, decided_by, note FROM mkt_bid_decision WHERE tender_id = $1::bigint ORDER BY id DESC", [id])).rows as Values[];
  const openDecision = decisions.some((x) => x.decision == null || x.decision === "Hold");
  const mayPropose = stage === "QR checked" || (stage === "Bid proposed" && !openDecision);
  const label = (name: string) => REGISTERS.tender.fields.find((f) => f.name === name)?.label ?? name;
  const facts = (names: string[]): [string, unknown][] => names.map((n) => [label(n), t[n]]);
  const snap = t.snapshot as Values | null;
  const moved = snap ? REGISTERS.tender.fields.filter((f) => !f.syncOnly && JSON.stringify(snap[f.name] ?? null) !== JSON.stringify(t[f.name] ?? null)) : [];
  const extraction = (t.extraction ?? null) as Values | null;
  const back = <input type="hidden" name="back" value={path} />;
  const tid = <input type="hidden" name="id" value={id} />;

  return (
    <FlowFrame>
      <FlowPage
        title={`${t.tender_ref} · ${show(t.client_name)}`}
        subtitle={show(t.nit_no)}
        back={{ href: "/marketing/tenders", label: "Tenders" }}
        actions={may ? <Link href={`/marketing/edit/tender/${id}`} className={buttonClass()}>Edit tender</Link> : undefined}
      >
        <Notice error={one(sp.error)} ok={one(sp.ok)} />
        <p className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">Stage: {stage}</Badge>
          {left !== null && band && <Badge tone={TONE[band]}>{left} days left ({band})</Badge>}
          <Badge tone="neutral">QR fit: {show(t.fit_result)}</Badge>
          <Badge tone="neutral">Result: {show(t.result)}</Badge>
        </p>

        <Panel id="summary" title="Summary">
          <Facts rows={[...facts(["source", "company", "tender_type", "work_description", "product_group", "quantity", "unit", "country", "funding", "export_fit", "owner", "document_link", "last_submission_date", "opening_date", "tender_fee", "emd_amount", "estimated_cost", "currency", "bid_validity_days", "contract_period_days", "price_type", "costing_attached"])]} />
        </Panel>
        <Panel id="extraction" title="Read from the tender document" subtitle="As given by the tender team's AI agent through the sync.">
          {extraction ? <Facts rows={EXTRACTION.map(([k, l]) => [l, extraction[k]])} /> : <p className="text-label text-ink-2">Nothing has been received from the document agent for this tender.</p>}
        </Panel>

        <Panel id="stage" title="Stage" subtitle="Only the moves the flow allows are offered. Each move is logged and can carry the Gmail id of the mail that caused it.">
          <div className="space-y-4 rounded-panel border border-line-2 bg-surface p-5">
            {!moves.length && !mayPropose && <p className="text-label text-ink-2">{stage === "Bid proposed" ? "Waiting for the approver's decision (Marketing home)." : "No further move from this stage."}</p>}
            {may && moves.length > 0 && (
              <form action={transitionAction} className="flex flex-wrap items-end gap-3">
                {tid}{back}
                <Field label="Move to"><Select name="to" required>{moves.map((s) => <option key={s}>{s}</option>)}</Select></Field>
                <Field label="Note"><Input name="note" className="sm:w-72" /></Field>
                <Field label="Mail (Gmail id)"><Input name="mailId" className="sm:w-48" /></Field>
                <button type="submit" className={buttonClass("primary")}>Move</button>
              </form>
            )}
            {may && mayPropose && (
              <form action={proposeBidAction} className="flex flex-wrap items-end gap-3">
                {tid}{back}
                <Field label="Propose"><Select name="proposal" required><option>Bid</option><option>No bid</option></Select></Field>
                <Field label="Reason *"><Input name="reason" required className="sm:w-96" /></Field>
                <button type="submit" className={buttonClass("primary")}>Send for decision</button>
              </form>
            )}
            {decisions.map((x, i) => (
              <p key={i} className="text-label text-ink-2">
                Proposed {show(x.proposal)} by {show(x.proposed_by)}: {show(x.reason)}. Decision: {x.decision ? `${show(x.decision)} by ${show(x.decided_by)}${x.note ? ` (${show(x.note)})` : ""}` : "waiting"}.
              </p>
            ))}
          </div>
        </Panel>

        <MarketingTable panel={{ table: "mkt-tender-certs", note: "Only a certificate verified with the customer, with verifier and date on record, can be added." }} scopeKey={id}>
          {may && (
            <form action={attachCertificateAction} className="mb-3 flex flex-wrap items-end gap-3">
              {tid}{back}
              <Field label="Certificate serial (Certificates page)"><Input name="serial" required inputMode="numeric" className="w-40" /></Field>
              <button type="submit" className={buttonClass()}>Add to this bid</button>
            </form>
          )}
        </MarketingTable>

        <Panel id="submission" title="Submission and result" subtitle="Once submitted, the figures of that day are frozen. A later change shows as the current status beside them.">
          <Facts rows={[...facts(["submitted_on", "emd_mode", "emd_ref"]), ["Submission mail", t.submission_mail_id ? gmailLink(String(t.submission_mail_id)) : null], ...facts(["result", "result_date", "our_price", "l1_price"]), ["Order received", t.order_received]]} />
          {snap && (
            <p className="mt-3 text-label text-ink-2">
              {moved.length ? "Changed since submission: " + moved.map((f) => `${f.label}: submitted ${show(snap[f.name])}, current ${show(t[f.name])}`).join("; ") + "." : "Nothing has changed since submission."}
            </p>
          )}
        </Panel>

        <MarketingTable panel={{ table: "mkt-tender-history", links: ["mail"] }} scopeKey={id} />
      </FlowPage>
    </FlowFrame>
  );
}
