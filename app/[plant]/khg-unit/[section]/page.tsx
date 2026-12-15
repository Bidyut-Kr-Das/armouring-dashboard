import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Panel } from "@/components/ui/panel";
import { ServerTable } from "@/components/table/server-table";
import { khgStatus, type KhgLoad, type KhgStatus } from "@/lib/khg/status";
import { sectionOf } from "@/lib/khg-unit/data";
import { KHG_SECTIONS, tabsKey, type KhgSection } from "@/lib/khg-unit/sections";
import { plantOf } from "@/lib/plant-request";
import type { KHG_TABLES } from "@/lib/tables/defs-khg";
import CallListApp from "@/components/khg/apps/call-list";
import CapitalGoodsApp from "@/components/khg/apps/capital-goods";
import DrumCagesApp from "@/components/khg/apps/drum-cages";
import ExtruderApp from "@/components/khg/apps/extruder-assembly";
import LandFillingApp from "@/components/khg/apps/land-filling";
import LintuShedApp from "@/components/khg/apps/lintu-shed";
import ShedLayoutApp from "@/components/khg/apps/shed-layout";
import ShedDiscussionApp from "@/components/khg/apps/shed-layout-discussion";
import { CopyText } from "@/components/khg/copy-text";
import { DocText } from "@/components/khg/doc-text";
import { GPT_PROMPTS, kickoff, layoutBrief, type HandoverDoc } from "@/lib/khg-unit/handover-docs";

type KhgTable = keyof typeof KHG_TABLES;
import { InnerTabs, KhgShell, SubjectPanel } from "../_shell";

// Cable mfg unit new – one sub-head (Puja, 14-Dec-26): its section of the MD's brief "Cable Manufacturing unit New"
// (14-Dec-26), then its data from the KHG website database (schema khg, the MD's handover of 14-Dec-26), loaded from
// the Capital Goods Vendor Master by npm run khg:sync. Read only: nothing here approves, sends or writes a sheet.
export const instant = false;

// The MD's subject apps, rebuilt with their own look (docs/khg-apps-rules.md sections 6–7; Puja 14-Dec-26): the first
// inner tabs of their section, one app per tab, edge to edge. Read only in this pass.
type KhgApp = { id: string; label: string; App: () => Promise<React.ReactNode> };
const APPS: Record<string, readonly KhgApp[]> = {
  "capital-goods": [{ id: "app", label: "Capital goods purchase", App: CapitalGoodsApp }],
  "shed-layout": [
    { id: "app", label: "Full layout (drawing)", App: ShedLayoutApp },
    { id: "discussion", label: "Layout discussion", App: ShedDiscussionApp },
  ],
  "lintu-shed": [{ id: "app", label: "Lintu shed", App: LintuShedApp }],
  "land-filling": [{ id: "app", label: "Land filling and barricading", App: LandFillingApp }],
  "drum-cages": [{ id: "app", label: "Drum storage cages", App: DrumCagesApp }],
  "extruder-assembly": [{ id: "app", label: "Extruder assembly", App: ExtruderApp }],
  "call-list": [{ id: "app", label: "Vendor call list", App: CallListApp }],
};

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

/** One inner tab: a page holds at most one table (CLAUDE.md); kids = a second tab row (a tracker's own tables). */
type Tab = { id: string; label: string; node?: React.ReactNode; kids?: Tab[] };

/** One subject tracker group: gates, activities, open points, items required, meeting updates – each its own tab. */
function trackerTab(g: NonNullable<KhgSection["groups"]>[number], T: (name: KhgTable, key?: string) => React.ReactNode): Tab {
  const id = g.key.replace(/[^a-z]/gi, "-").toLowerCase();
  if (g.activitiesOnly) return { id, label: g.title, node: <Panel id={`act-${id}`} title={g.title} subtitle="Activities, with status, delay and the last meeting update">{T("khg-activities", g.key)}</Panel> };
  const kids: Tab[] = [
    { id: "gates", label: "Gates", node: <Panel id={`gates-${id}`} title={`${g.title} – gates`} subtitle="Activities per gate: completed, overdue, red; Closed when every activity is complete">{T("khg-gates", g.key)}</Panel> },
    { id: "activities", label: "Activities", node: <Panel id={`act-${id}`} title={`${g.title} – activities`} subtitle="Status, delay (from the plan dates), RAG, blocker, next action and the last meeting update">{T("khg-activities", g.key)}</Panel> },
    { id: "open", label: "Open for next meeting", node: <Panel id={`open-${id}`} title={`${g.title} – open for the next meeting`} subtitle="Open questions, and red / amber or blocked activities">{T("khg-open-points", g.key)}</Panel> },
    { id: "items", label: "Items required", node: <Panel id={`items-${id}`} title={`${g.title} – items required`} subtitle="Required, available and balance">{T("khg-items-required", g.key)}</Panel> },
  ];
  if (g.key === "EXTRUDER") kids.push({ id: "notes", label: "Discussion notes", node: <Panel id={`notes-${id}`} title={`${g.title} – discussion notes`} subtitle="Discussion Notes tab: every discussion point, newest first; a later note can supersede an earlier one">{T("khg-discussion-notes", g.key)}</Panel> });
  kids.push({ id: "meetings", label: "Meeting updates", node: <Panel id={`mtg-${id}`} title={`${g.title} – meeting updates`} subtitle="Meeting Updates tab: every update from the review meetings, newest first">{T("khg-meeting-updates", g.key)}</Panel> });
  return { id, label: g.title, kids };
}

export default async function KhgUnitSection({ params, searchParams }: { params: Promise<{ plant: string; section: string }>; searchParams: Promise<{ tab?: string }> }) {
  await connection();
  const plant = await plantOf(params);
  const { section } = await params;
  const x = KHG_SECTIONS.find((s) => s.slug === section);
  const s = x && sectionOf(x.no);
  if (!x || !s || plant !== "kgp") notFound(); // Kharagpur only (user, 14-Dec-26)
  const st = await khgStatus();
  const key = tabsKey(x);
  const T = (name: KhgTable, scope?: string) => <ServerTable name={name} machineCode="KGP" scopeKey={scope || undefined} />;
  const P = (id: string, label: string, title: string, subtitle: string, table: React.ReactNode): Tab => ({ id, label, node: <Panel id={id} title={title} subtitle={subtitle}>{table}</Panel> });
  const tabs: Tab[] = [
    // The app in its own look, edge to edge (the shell's side padding taken back).
    ...(APPS[x.slug] ?? []).map(({ id, label, App }): Tab => ({ id, label, node: <div id="app" className="-mx-4 sm:-mx-6"><App /></div> })),
    {
      id: "overview",
      label: "Overview",
      node: (
        <>
          <SubjectPanel s={s} />
          {x.layout && (
            <>
              {/* The drawing, its points to decide and the revisions are in the Full layout tab (the app). */}
              <Doc id="layout-brief" d={layoutBrief} note="Drum handling basis, crane facts, building facts, machines, open points" />
              <Doc id="kickoff" d={kickoff} note="Scope of the expansion as listed by the MD; points unclear in the recording" />
            </>
          )}
          {x.purchase && (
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
          )}
          {x.calls && (
            <Panel id="switch" title="Stop switch" subtitle="Only the MD can change it; when Stopped the call list is empty">
              <ul className="text-md">
                {(st?.control ?? []).map((c) => (
                  <li key={c.key}>
                    <span className="font-semibold">{c.key}</span>: {c.value} <span className="text-label text-ink-2">({c.changedBy}, {when(c.changedOn)})</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Sources x={x} st={st} />
        </>
      ),
    },
    ...(x.cages
      ? [
          P("cages", "Cages", "Cages A, B, C, M", "Handed over, ready for handover or in progress; the holder answers for damage repairs", T("khg-cage-status")),
          P("cage-work", "Cage work", "Cage work", "Cage Work tab: every stage of every cage", T("khg-cage-work")),
        ]
      : []),
    ...(x.landfill
      ? [
          P("lf-entries", "Daily entries", "Land filling – daily entries", "One row per vehicle / bill: quantity, rate, freight and amount", T("khg-lf-entries")),
          P("lf-cost", "Spent vs estimate", "Spent against the requirement estimate", "Daily entries against Requirements (quantity × confirmed rate)", T("khg-lf-cost")),
          P("wall-quotes", "Wall quotations", "Boundary wall (Sun City side) – quotations", "KHG – Boundary Wall Assessment: per metre, lowest first", T("khg-wall-quotations")),
          P("wall-segments", "Wall segment survey", "Boundary wall – segment survey", "Segment Survey tab (blank in the sheet so far)", T("khg-wall-segments")),
        ]
      : []),
    ...(x.groups ?? []).map((g) => trackerTab(g, T)),
    ...(x.purchase
      ? [
          P("pending", "Pending items", "Pending items", "App – Pending Items. Needs the MD = open with no decision yet. Approve is not send: nothing is sent from here", T("khg-pending")),
          P("checklist", "MD checklist", "MD checklist", "App – MD Checklist: G = given by MD, R = MD to come back", T("khg-checklist")),
          P("requirements", "Requirements", "Requirements", "RFQs with their plant / site (App – Requirement Site); mails and replies from the Mail Log", T("khg-requirements")),
          P("items", "Items", "Purchase / service items", "One row per vendor tab: vendors · mailed · replied", T("khg-items")),
          P("offers", "Offers", "Offers", "App – RFQ Vendors: our status, total offer, terms", T("khg-offers")),
          P("compare", "Compare", "Compare – rate per piece", "Item-wise prices (Rs each, ex-GST), lowest first per item", T("khg-compare")),
          P("quotations", "Quotation files", "Quotation files", "App – Quotations (Drive folder Capital Goods RFQ – Vendor Quotations)", T("khg-quotations")),
          P("mails", "Mails sent", "Mails sent", "Mail Log (written by n8n only), from purchase3", T("khg-mails")),
          P("vendors", "Vendors", "Vendors", "Every vendor tab; one row per company per tab. IndiaMART call-forward numbers are not shown", T("khg-vendors")),
        ]
      : []),
    ...(x.tabs
      ? [
          P("vendors", "Vendors", "Vendors", x.tabs.join(" · "), T("khg-vendors", key)),
          P("mails", "Mails", "Mails to these vendors", "Mail Log rows of the vendors above", T("khg-mails", key)),
        ]
      : []),
    ...(x.engineers ? [P("engineers", "Service engineers", "Extruder service engineers", "Individuals: no contact without MD approval", T("khg-engineers"))] : []),
    ...(x.calls
      ? [
          P("due", "Calls due", "Calls due", "No reply 3 h (trial until 15-Dec night) then 2 days after the first mail or the last reminder; RFQs on hold left out", T("khg-calls-due")),
          P("not-responding", "Not responding", "Not responding", "3 or more calls marked Not responding", T("khg-not-responding")),
          P("call-log", "Call log", "Call log", "App – Call Log", T("khg-call-log")),
          P("alerts", "Alerts", "Alerts", "App – Alerts (n8n call list job)", T("khg-alerts")),
        ]
      : []),
  ];
  const [a, b] = ((await searchParams).tab ?? "").split("/");
  const top = tabs.find((t) => t.id === a) ?? tabs[0];
  const leaf = top.kids ? (top.kids.find((t) => t.id === b) ?? top.kids[0]) : top;
  return (
    <KhgShell plant={plant} section={x.slug} title={x.label}>
      <InnerTabs label="Tables" tabs={tabs} current={top.id} href={(t) => `?tab=${t.id}`} />
      {top.kids && <InnerTabs label={top.label} tabs={top.kids} current={leaf.id} href={(t) => `?tab=${top.id}/${t.id}`} />}
      {leaf.node}
    </KhgShell>
  );
}
