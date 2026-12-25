import { Accordion } from "@/components/ui/accordion";
import { FileText } from "lucide-react";
import { connection } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FlowPage, InnerTabs } from "@/components/flow/page";
import { buttonClass } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { Panel } from "@/components/ui/panel";
import { can } from "@/lib/access/roles";
import { db } from "@/lib/db";
import { missingDocuments } from "@/lib/marketing/qr";
import { readRow, ready } from "@/lib/marketing/read";
import { REGISTERS, type Values } from "@/lib/marketing/registers";
import { daysLeft, dueBand, istToday } from "@/lib/marketing/rules";
import { DECISION_STAGES, gmailLink, PRE_BID_STAGES, TRANSITIONS, type Stage } from "@/lib/marketing/stages";
import { TABLES, type TableName } from "@/lib/tables/defs";
import { NotConnected } from "@/components/ui/not-connected";
import { ENQUIRY_STAGES, readRules } from "@/lib/marketing/write";
import { prismaDb } from "@/lib/tender/sql";
import { requireFlowUser } from "../../../flow/_auth";
import { FlowFrame } from "../../../flow/_frame";
import { attachCertificateAction, createEnquiryAction, issueQrReportAction, proposeBidAction, runQrCheckAction, transitionAction } from "../../actions";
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
 * current figures (R4), and the history with the mails that moved it (R6, R8). QR lines with the check and the issued reports, the costing check, the hand-over to enquiry and contract (§9), and the viability review.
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
  // Phase 2 tables come with their own migration: without it the page shows phase 1 only.
  const qr = await ready(d, "mkt_qr_line");
  const missing = qr ? missingDocuments((await d.query("SELECT match_status, gap_note, requirement_text FROM mkt_qr_line WHERE tender_id = $1::bigint ORDER BY id", [id])).rows) : [];
  // Phase 3 likewise (migration 20261214200000_marketing_bg_emd).
  const costing = await ready(d, "mkt_costing_check");
  const hasCosting = costing && (await d.query("SELECT 1 FROM mkt_costing_check WHERE tender_id = $1::bigint", [id])).rows.length > 0;
  const tid = <input type="hidden" name="id" value={id} />;
  // One table per tab: stacked tables each sized to the window pushed each other and the page jumped (user, 17-Dec-26).
  const names: TableName[] = [...(qr ? ["mkt-qr-lines", "mkt-qr-reports"] as const : []), "mkt-tender-certs", ...(costing ? ["mkt-costing"] as const : []), ...(qr ? ["mkt-viability"] as const : []), "mkt-tender-history"];
  const tabs = [{ id: "overview", label: "Overview" }, ...names.map((n) => ({ id: n, label: TABLES[n].title }))];
  const tab = tabs.find((x) => x.id === one(sp.tab))?.id ?? "overview";
  const back = <input type="hidden" name="back" value={tab === "overview" ? path : `${path}?tab=${tab}`} />;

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

        <InnerTabs label="Tables" tabs={tabs} current={tab} href={(x) => `?tab=${x.id}`} />
        {tab === "overview" && (
          <>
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
                {moves.includes("Contract") && <Field label="ERP sales contract no. *"><Input name="contractRef" required className="sm:w-48" /></Field>}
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

        <Panel id="submission" title="Submission and result" subtitle="Once submitted, the figures of that day are frozen. A later change shows as the current status beside them.">
          <Facts rows={[...facts(["submitted_on", "emd_mode", "emd_ref"]), ["Submission mail", t.submission_mail_id ? gmailLink(String(t.submission_mail_id)) : null], ...facts(["result", "result_date", "our_price", "l1_price"]), ["Order received", t.order_received]]} />
          {snap && (
            <p className="mt-3 text-label text-ink-2">
              {moved.length ? "Changed since submission: " + moved.map((f) => `${f.label}: submitted ${show(snap[f.name])}, current ${show(t[f.name])}`).join("; ") + "." : "Nothing has changed since submission."}
            </p>
          )}
        </Panel>

        {/* Hand-over (guide §9): the enquiry made from this tender and the ERP contract it became, same tender ref. */}
        <Panel id="handover" title="Enquiry and contract" subtitle="A bid-approved tender becomes an enquiry with the same tender ref. The ERP sales contract no. is noted when the tender moves to Contract.">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-panel border border-line-2 bg-surface p-5 text-body">
            {t.docket_no ? (
              <span>Enquiry: <Link href={`/enquiry/docket/${encodeURIComponent(String(t.docket_no))}`} className="font-medium text-accent-ink hover:underline">{String(t.docket_no)}</Link></span>
            ) : may && ENQUIRY_STAGES.includes(stage) ? (
              <form action={createEnquiryAction}>{tid}{back}<button type="submit" className={buttonClass()}>Create enquiry from this tender</button></form>
            ) : (
              <span className="text-ink-2">Enquiry: none yet{ENQUIRY_STAGES.includes(stage) ? "" : " (after the bid is approved)"}</span>
            )}
            {t.contract_ref ? (
              <span>Sales contract: <Link href="/contract/sales-contract" className="font-medium text-accent-ink hover:underline">{String(t.contract_ref)}</Link></span>
            ) : (
              <span className="text-ink-2">Sales contract: none yet (made in ERP after the order)</span>
            )}
          </div>
        </Panel>
          </>
        )}

        {/* QR & Fit (guide §10): the lines, the check (§5.2), the missing documents (§5.3) and the issued reports (R4). */}
        {tab === "mkt-qr-lines" && (
            <MarketingTable panel={{ table: "mkt-qr-lines", edit: "qr-line", add: may ? { register: "qr-line", label: "Add QR line", preset: { tender_id: id, mandatory: "true" } } : undefined,
              note: "Supply, order value, type test, turnover and net worth lines are checked against the ERP sale bills, the Type Test ledger and the Credentials Master. Other lines are set by hand." }} scopeKey={id}>
              {may && (
                <div className="mb-3 flex flex-wrap gap-3">
                  <form action={runQrCheckAction}>{tid}{back}<button type="submit" className={buttonClass("primary")}>Run QR check</button></form>
                  <form action={issueQrReportAction}>{tid}{back}<button type="submit" className={buttonClass()}>Issue QR report</button></form>
                </div>
              )}
              {missing.length > 0 && (
                <div className="mb-3">
                  <Accordion icon={<FileText className="size-4" aria-hidden />} title="Missing documents" badge={<Badge tone="warning">{missing.length}</Badge>}>
                    <ul className="list-disc pl-5 text-label text-ink-2">{missing.map((m) => <li key={m}>{m}</li>)}</ul>
                  </Accordion>
                </div>
              )}
            </MarketingTable>
        )}
        {tab === "mkt-qr-reports" && <MarketingTable panel={{ table: "mkt-qr-reports", note: "Each report keeps the lines and the fit as they were when it was issued. Use the table's Excel export for a copy." }} scopeKey={id} />}

        {tab === "mkt-tender-certs" && (
        <MarketingTable panel={{ table: "mkt-tender-certs", note: "Only a certificate verified with the customer, with verifier and date on record, can be added." }} scopeKey={id}>
          {may && (
            <div className="mb-3">
              <Accordion title="Add a certificate to this bid" open={!!sp.error}>
                <form action={attachCertificateAction} className="flex flex-wrap items-end gap-3">
              {tid}{back}
              <Field label="Certificate serial (Certificates page)"><Input name="serial" required inputMode="numeric" className="w-40" /></Field>
              <button type="submit" className={buttonClass()}>Add to this bid</button>
            </form>
              </Accordion>
            </div>
          )}
        </MarketingTable>
        )}

        {/* Costing checks (guide §3.9, §5.7). */}
        {tab === "mkt-costing" && (
          <MarketingTable panel={{ table: "mkt-costing", edit: "costing", add: may && !hasCosting ? { register: "costing", label: "Add costing check", preset: { tender_id: id } } : undefined,
            note: `Drum and inspection cost quoted against the standard: flagged when the difference is above ${rules.cost_variance_pct}% of the standard. The standards are typed here.` }} scopeKey={id}>
            <div className="mb-3">
              <NotConnected message="Blocked prices are not checked automatically.">The master sheet of the 4 prices that are not to be quoted has not been given, so a blocked price is ticked by hand on the costing check and nothing is stopped.</NotConnected>
            </div>
          </MarketingTable>
        )}

        {tab === "mkt-viability" && (
          <MarketingTable panel={{ table: "mkt-viability", edit: "viability", add: may ? { register: "viability", label: "Add viability review", preset: { tender_id: id, ...(t.price_type ? { price_type: String(t.price_type) } : {}) } } : undefined,
            note: "Post-participation assessment: viable or not viable, firm and variable price separately, with the reason." }} scopeKey={id}>
            {may && <p className="mb-3"><Link href={`/marketing/edit/trial/new?tender_id=${id}`} className="text-label font-medium text-accent-ink hover:underline">Log this tender in the QR trial</Link></p>}
          </MarketingTable>
        )}

        {tab === "mkt-tender-history" && <MarketingTable panel={{ table: "mkt-tender-history", links: ["mail"] }} scopeKey={id} />}
      </FlowPage>
    </FlowFrame>
  );
}
