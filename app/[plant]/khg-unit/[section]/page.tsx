import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Panel } from "@/components/ui/panel";
import { ServerTable } from "@/components/table/server-table";
import { khgStatus, type KhgStatus } from "@/lib/khg/status";
import { sectionOf } from "@/lib/khg-unit/data";
import { KHG_SECTIONS, tabsKey, type KhgSection } from "@/lib/khg-unit/sections";
import { plantOf } from "@/lib/plant-request";
import type { KHG_TABLES } from "@/lib/tables/defs-khg";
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

/** Where this page's data comes from: the last load, what was skipped, and the trackers not shared with the app yet. */
function Sources({ x, st }: { x: KhgSection; st: KhgStatus | null }) {
  const notShared = (x.trackers ?? []).filter((t) => !t.shared);
  const skipped = Object.entries(st?.skipped ?? {});
  return (
    <Panel id="sources" title="Data sources" subtitle="Read only from the sheets; the sheets stay the source of truth">
      <ul className="space-y-1 text-label">
        <li>
          {st?.loadedAt ? `Capital Goods Vendor Master loaded ${when(st.loadedAt)} IST (npm run khg:sync).` : "Not loaded yet: run npm run khg:sync."}
          {skipped.length > 0 && ` Not loaded: ${skipped.map(([why, n]) => `${n} × ${why}`).join("; ")}.`}
        </li>
        {notShared.map((t) => (
          <li key={t.sheetId} className="text-warning">
            {t.name}: not shared with the app&apos;s Google service account yet, so its rows are not loaded. Shared as Viewer, it loads with the next sync.
          </li>
        ))}
      </ul>
    </Panel>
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
  const T = (name: keyof typeof KHG_TABLES, scoped = false) => <ServerTable name={name} machineCode="KGP" scopeKey={scoped && key ? key : undefined} />;
  return (
    <KhgShell plant={plant} title={x.label}>
      <SubjectPanel s={s} />
      {x.purchase && (
        <>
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
          <Panel id="vendors" title="Vendors" subtitle={x.tabs.join(" · ")}>{T("khg-vendors", true)}</Panel>
          <Panel id="mails" title="Mails to these vendors" subtitle="Mail Log rows of the vendors above">{T("khg-mails", true)}</Panel>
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
