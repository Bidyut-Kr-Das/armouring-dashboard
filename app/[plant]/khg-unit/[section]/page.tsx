import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Panel } from "@/components/ui/panel";
import { ServerTable } from "@/components/table/server-table";
import { khgStatus, type KhgLoad, type KhgStatus } from "@/lib/khg/status";
import { sectionOf } from "@/lib/khg-unit/data";
import { KHG_SECTIONS, tabsKey, type KhgSection } from "@/lib/khg-unit/sections";
import { plantOf } from "@/lib/plant-request";
import type { KHG_TABLES } from "@/lib/tables/defs-khg";
import { ShedPlan } from "@/components/khg/shed-plan";
import { OPEN, REVS } from "@/lib/khg-unit/shed-layout";
import { CopyText } from "@/components/khg/copy-text";
import { DocText } from "@/components/khg/doc-text";
import { GPT_PROMPTS, kickoff, layoutBrief, type HandoverDoc } from "@/lib/khg-unit/handover-docs";

type KhgTable = keyof typeof KHG_TABLES;
import { KhgShell, SubjectPanel } from "../_shell";

// Cable mfg unit new – one sub-head (Puja, 14-Dec-26): its section of the MD's brief "Cable Manufacturing unit New"
// (14-Dec-26), then its data from the KHG website database (schema khg, the MD's handover of 14-Dec-26), loaded from
// the Capital Goods Vendor Master by npm run khg:sync. Read only: nothing here approves, sends or writes a sheet.
export const instant = false;

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const x = KHG_SECTIONS.find((s) => s.slug === section);
  return { title: x ? `Cable mfg unit new – ${x.label}` : "Cable mfg unit new" };
}

const when = (d: Date) => d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });

const skippedText = (l: KhgLoad) => {
  const e = Object.entries(l.skipped);
  return e.length ? ` Not loaded: ${e.map(([why, n]) => `${n} × ${why}`).join("; ")}.` : "";
};

/** Where this page's data comes from: the last loads, what was skipped, and the trackers not shared with the app yet. */
function Sources({ x, st }: { x: KhgSection; st: KhgStatus | null }) {
  const notShared = (x.trackers ?? []).filter((t) => !t.shared);
  const vm = st?.vendorMaster, tr = st?.trackers;
  return (
    <Panel id="sources" title="Data sources" subtitle="Read only from the sheets; the sheets stay the source of truth">
      <ul className="space-y-1 text-label">
        <li>{vm ? `Capital Goods Vendor Master loaded ${when(vm.at)} IST (npm run khg:sync).${skippedText(vm)}` : "Capital Goods Vendor Master not loaded yet: run npm run khg:sync."}</li>
        {x.groups && <li>{tr ? `${tr.source} – loaded ${when(tr.at)} IST.${skippedText(tr)}` : "Subject trackers not loaded yet."}</li>}
        {notShared.map((t) => (
          <li key={t.sheetId} className="text-warning">
            {t.name}: not shared with the app&apos;s Google service account yet, so npm run khg:sync cannot refresh it. Shared as Viewer, it loads with every sync.
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** A handover document, folded: the MD's text as he wrote it. */
function Doc({ id, d, note }: { id: string; d: HandoverDoc; note: string }) {
  return (
    <Panel id={id} title={d.title} subtitle={`${note} · ${d.file}, developer handover pack of 14-Dec-2026`}>
      <details>
        <summary className="cursor-pointer text-md font-semibold text-accent">Show the document</summary>
        <DocText text={d.text} />
      </details>
    </Panel>
  );
}

/** One subject tracker group: gates, activities, open points, items required, meeting updates. */
function TrackerGroup({ g, T }: { g: NonNullable<KhgSection["groups"]>[number]; T: (name: KhgTable, key?: string) => React.ReactNode }) {
  const id = g.key.replace(/[^a-z]/gi, "-").toLowerCase();
  if (g.activitiesOnly) return <Panel id={`act-${id}`} title={g.title} subtitle="Activities, with status, delay and the last meeting update">{T("khg-activities", g.key)}</Panel>;
  return (
    <>
      <Panel id={`gates-${id}`} title={`${g.title} – gates`} subtitle="Activities per gate: completed, overdue, red; Closed when every activity is complete">{T("khg-gates", g.key)}</Panel>
      <Panel id={`act-${id}`} title={`${g.title} – activities`} subtitle="Status, delay (from the plan dates), RAG, blocker, next action and the last meeting update">{T("khg-activities", g.key)}</Panel>
      <Panel id={`open-${id}`} title={`${g.title} – open for the next meeting`} subtitle="Open questions, and red / amber or blocked activities">{T("khg-open-points", g.key)}</Panel>
      <Panel id={`items-${id}`} title={`${g.title} – items required`} subtitle="Required, available and balance">{T("khg-items-required", g.key)}</Panel>
      {g.key === "EXTRUDER" && <Panel id={`notes-${id}`} title={`${g.title} – discussion notes`} subtitle="Discussion Notes tab: every discussion point, newest first; a later note can supersede an earlier one">{T("khg-discussion-notes", g.key)}</Panel>}
      <Panel id={`mtg-${id}`} title={`${g.title} – meeting updates`} subtitle="Meeting Updates tab: every update from the review meetings, newest first">{T("khg-meeting-updates", g.key)}</Panel>
    </>
  );
}

export default async function KhgUnitSection({ params }: { params: Promise<{ plant: string; section: string }> }) {
  await connection();
  const plant = await plantOf(params);
  const { section } = await params;
  const x = KHG_SECTIONS.find((s) => s.slug === section);
  const s = x && sectionOf(x.no);
  if (!x || !s || plant !== "kgp") notFound(); // Kharagpur only (user, 14-Dec-26)
  const st = await khgStatus();
  const key = tabsKey(x);
  const T = (name: KhgTable, scope?: string) => <ServerTable name={name} machineCode="KGP" scopeKey={scope || undefined} />;
  return (
    <KhgShell plant={plant} section={x.slug} title={x.label}>
      <SubjectPanel s={s} />
      {x.layout && (
        <>
          <Panel id="drawing" title={`Shed A, B, C full layout – ${REVS[REVS.length - 1][0]}`} subtitle="The MD's working drawing, to scale in metres: tap a block for its size and notes. Draft for discussion; not sent to anyone">
            <ShedPlan />
          </Panel>
          <Panel id="decide" title="Points to decide on this drawing">
            <ol className="list-decimal space-y-1 pl-5 text-md">{OPEN.map((o) => <li key={o}>{o}</li>)}</ol>
          </Panel>
          <Panel id="blocks" title="All blocks" subtitle="Sizes are typical estimates (length × width, metres) until vendor drawings come">{T("khg-shed-blocks")}</Panel>
          <Doc id="layout-brief" d={layoutBrief} note="Drum handling basis, crane facts, building facts, machines, open points" />
          <Doc id="kickoff" d={kickoff} note="Scope of the expansion as listed by the MD; points unclear in the recording" />
          <Panel id="revisions" title="Revisions">
            <ul className="space-y-1 text-md">{[...REVS].reverse().map(([r, t]) => <li key={r + t}><b>{r}</b>: {t}</li>)}</ul>
          </Panel>
        </>
      )}
      {x.cages && (
        <>
          <Panel id="cages" title="Cages A, B, C, M" subtitle="Handed over, ready for handover or in progress; the holder answers for damage repairs">{T("khg-cage-status")}</Panel>
          <Panel id="cage-work" title="Cage work" subtitle="Cage Work tab: every stage of every cage">{T("khg-cage-work")}</Panel>
        </>
      )}
      {x.landfill && (
        <>
          <Panel id="lf-entries" title="Land filling – daily entries" subtitle="One row per vehicle / bill: quantity, rate, freight and amount">{T("khg-lf-entries")}</Panel>
          <Panel id="lf-cost" title="Spent against the requirement estimate" subtitle="Daily entries against Requirements (quantity × confirmed rate)">{T("khg-lf-cost")}</Panel>
          <Panel id="wall-quotes" title="Boundary wall (Sun City side) – quotations" subtitle="KHG – Boundary Wall Assessment: per metre, lowest first">{T("khg-wall-quotations")}</Panel>
          <Panel id="wall-segments" title="Boundary wall – segment survey" subtitle="Segment Survey tab (blank in the sheet so far)">{T("khg-wall-segments")}</Panel>
        </>
      )}
      {x.groups?.map((g) => <TrackerGroup key={g.key} g={g} T={T} />)}
      {x.purchase && (
        <>
          <Panel id="gpt" title="ChatGPT vendor-search prompts" subtitle="The MD runs these in ChatGPT himself; the results are merged into the vendor tabs with Added by = ChatGPT. Copy only: nothing is run or sent from here">
            <div className="space-y-2">
              {GPT_PROMPTS.map((d) => (
                <details key={d.file} className="rounded-lg border border-line px-3 py-2">
                  <summary className="cursor-pointer text-md font-semibold">{d.title}</summary>
                  <div className="my-2"><CopyText text={d.text} /></div>
                  <DocText text={d.text} skipTitle={false} />
                </details>
              ))}
            </div>
          </Panel>
          <Panel id="pending" title="Pending items" subtitle="App – Pending Items. Needs the MD = open with no decision yet. Approve is not send: nothing is sent from here">{T("khg-pending")}</Panel>
          <Panel id="checklist" title="MD checklist" subtitle="App – MD Checklist: G = given by MD, R = MD to come back">{T("khg-checklist")}</Panel>
          <Panel id="requirements" title="Requirements" subtitle="RFQs with their plant / site (App – Requirement Site); mails and replies from the Mail Log">{T("khg-requirements")}</Panel>
          <Panel id="items" title="Purchase / service items" subtitle="One row per vendor tab: vendors · mailed · replied">{T("khg-items")}</Panel>
          <Panel id="offers" title="Offers" subtitle="App – RFQ Vendors: our status, total offer, terms">{T("khg-offers")}</Panel>
          <Panel id="compare" title="Compare – rate per piece" subtitle="Item-wise prices (Rs each, ex-GST), lowest first per item">{T("khg-compare")}</Panel>
          <Panel id="quotations" title="Quotation files" subtitle="App – Quotations (Drive folder Capital Goods RFQ – Vendor Quotations)">{T("khg-quotations")}</Panel>
          <Panel id="mails" title="Mails sent" subtitle="Mail Log (written by n8n only), from purchase3">{T("khg-mails")}</Panel>
          <Panel id="vendors" title="Vendors" subtitle="Every vendor tab; one row per company per tab. IndiaMART call-forward numbers are not shown">{T("khg-vendors")}</Panel>
        </>
      )}
      {x.tabs && (
        <>
          <Panel id="vendors" title="Vendors" subtitle={x.tabs.join(" · ")}>{T("khg-vendors", key)}</Panel>
          <Panel id="mails" title="Mails to these vendors" subtitle="Mail Log rows of the vendors above">{T("khg-mails", key)}</Panel>
        </>
      )}
      {x.engineers && <Panel id="engineers" title="Extruder service engineers" subtitle="Individuals: no contact without MD approval">{T("khg-engineers")}</Panel>}
      {x.calls && (
        <>
          <Panel id="switch" title="Stop switch" subtitle="Only the MD can change it; when Stopped the call list is empty">
            <ul className="text-md">
              {(st?.control ?? []).map((c) => (
                <li key={c.key}>
                  <span className="font-semibold">{c.key}</span>: {c.value} <span className="text-label text-ink-2">({c.changedBy}, {when(c.changedOn)})</span>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel id="due" title="Calls due" subtitle="No reply 3 h (trial until 15-Dec night) then 2 days after the first mail or the last reminder; RFQs on hold left out">{T("khg-calls-due")}</Panel>
          <Panel id="not-responding" title="Not responding" subtitle="3 or more calls marked Not responding">{T("khg-not-responding")}</Panel>
          <Panel id="call-log" title="Call log" subtitle="App – Call Log">{T("khg-call-log")}</Panel>
          <Panel id="alerts" title="Alerts" subtitle="App – Alerts (n8n call list job)">{T("khg-alerts")}</Panel>
        </>
      )}
      <Sources x={x} st={st} />
    </KhgShell>
  );
}
