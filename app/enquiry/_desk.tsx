import { after, connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { Suspense, type CSSProperties } from "react";
import { Skeleton } from "@/components/ui/feedback";
import Link from "next/link";
import { FlowPage } from "@/components/flow/page";
import { SettingsSheet } from "@/components/ui/sheet";
import { ServerTable, tableProps, type TableOptions } from "@/components/table/server-table";
import { CLEAR_EDIT, DOC_STATES, TENDER_TABLES } from "@/lib/tables/defs-tender";
import { requiredSql } from "@/lib/tender/item-docs-rules";
import { allocatedToOptions } from "@/lib/tender/enquiry-detail";
import { readAssignedCounts } from "@/lib/tender/enquiry-edit";
import { prismaDb } from "@/lib/tender/sql";
import { mayWriteGtp } from "@/lib/gtp/desk";
import { clientColumns, TABLES } from "@/lib/tables/defs";
import { ownDocketsText, tableFor } from "@/lib/tables/own";
import { GTP_TABLES } from "@/lib/tables/defs-gtp";
import { openDocket } from "./docket/open";
import { EnquiriesReadTable, EnquiriesTable } from "./_tables";
import { ContractGtpTable } from "../contract/_contract-gtp";
import { SupplyDeskTable } from "../masters/_supply/desk";
import { NewEnquiryForm } from "./_form";
import { mayWriteEnquiry } from "./_access";
import { QuickSelects, type QuickGroup } from "./_quick-selects";
import type { TableName } from "@/lib/tables/defs";
import { TENDER_PAGES, tenderPage, type TenderStage } from "@/lib/tender/pages";
import { requireFlowUser } from "../flow/_auth";
import { FlowFrame } from "../flow/_frame";
import { can } from "@/lib/access/roles";
import { onlyPart, partsOf } from "@/lib/access/columns";

import { JobButton, RefreshButton } from "./docket/_edit";
import { compareCostingsAction, costPendingAction } from "./docket/actions";
import { db } from "@/lib/db";
import { readPageSummaries, summaryKey } from "@/lib/tender/page-summary";
import { LogisticsGate, LogisticsInfo } from "../logistics/_gate";
import { AuctionDesk } from "../logistics/_auction";
import { deskFreshness, deskSheet } from "@/lib/tender/sync/freshness";
import { syncSheetAction } from "./actions";

/**
 * One page of the enquiry or quotation desk (merged from laser-tender, lib/tender/pages.ts): its shared table, company
 * level, signed-in readers only (commercial data, as Business Flow). `?status=` opens the mails on one status.
 */
export async function DeskPage({ stage, params, searchParams }: { stage: TenderStage; params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { slug } = await params;
  const page = tenderPage(stage, slug);
  // Pages moved off the Quotation desk to Masters (user, 15-Dec-26): old links still land.
  if (!page && stage === "quotation" && tenderPage("masters", slug)) redirect(`/masters/${slug}`);
  if (!page) notFound();
  // The enquiry desk is one page, Enquiries: a docket's items, documents, PV terms and mails are in its row's dropdown (user, 15-Dec-26).
  // Standard CSD and Type test reports are masters of their own under 1 Enquiry (user, 16-Dec-26).
  if (stage === "enquiry" && slug !== "enquiries" && page.group !== "Standard documents") redirect("/enquiry/enquiries");
  // AI costing runs by itself in the background whenever the desk is opened (at most one batch every 10 minutes), 16-Dec-26
  if ((stage === "enquiry" && slug === "enquiries") || stage === "quotation")
    after(async () => {
      try {
        const { autoCostBatch } = await import("@/lib/tender/auto-cost");
        const { todayIst } = await import("@/lib/tender/logistics-data");
        await autoCostBatch(prismaDb(db, 280_000), todayIst(), 240_000);
      } catch (e) { console.error("[AutoCost]", e); }
    });
  const sp = await searchParams;
  const { status, allocatedTo } = sp;
  const quick = quickPicks(sp);
  const user = await requireFlowUser(`/${stage}/${slug}`);
  // a person kept to the dockets allocated to him reads the same list, narrowed (user, 17-Dec-26; lib/access/own-dockets.ts);
  // everyone reads it without the column sets not given to him (user, 18-Dec-26; lib/access/columns.ts)
  const fullDef = TABLES[page.table as TableName];
  const mine = tableFor(fullDef, user);
  if (mine === null) notFound();
  const ownDef = mine !== fullDef ? mine : undefined; // the same for every viewer when nothing is taken out: the cached first page
  const open = new Set(mine.columns.map((c) => c.key));

  if (page.roles && !page.roles.includes(user.role ?? "")) notFound(); // e.g. Asset: the roles that may view everything
  // The enquiry list (laser-tender home): the docket number opens its details in a side window; "Refresh data" for those who may edit enquiries.
  const enquiries = page.table === "tq-enquiries";
  const mayEdit = enquiries && (can(user, "edit.enquiry") || can(user, "edit.tender"));
  // The editable cells of the list: also the "user" role (Puja, 15-Dec-26); viewer stays read only.
  const mayEditRows = mayEdit || (enquiries && can(user, "edit.enquiryRows"));
  const options: TableOptions = {
    ...(ownDef ? { def: ownDef } : { name: page.table as TableName }),
    machineCode: "FLOW",
    plant: "kgp",
    // ?allocatedTo= (the "Assigned tenders by person" links below): one person's enquiries; empty = the unallocated ones
    initialFilters: typeof status === "string" && status ? { status: [status] }
      : enquiries ? { ...(typeof allocatedTo === "string" ? { allocatedTo: [allocatedTo] } : {}), ...Object.fromEntries(Object.entries(quickFilters(quick)).filter(([k]) => open.has(k))) } : undefined,
    // From / To of enquiry date and quotation date (Puja, 15-Dec-26), from the filter row above the list
    initialRange: enquiries || page.table === "tq-quotations" ? dateRanges(sp) : undefined,
  };
  // Those who may edit edit in the rows, as in laser-tender's list; everyone else reads the same table.
  // "Generate" in the Auto costing column needs the right the costing actions ask for (app/quotation/costing/[docket]/actions.ts): the admin, who may also edit.
  const mayWrite = enquiries && mayWriteEnquiry(user);
  const below = enquiries ? <QuickFilters path={`/${stage}/${slug}`} sp={sp} picks={quick} own={user.own} open={open} part={onlyPart(user)} /> : null;
  // The Compare window of a line's GTP cell (./_gtp-compare.tsx)
  const diff = GTP_TABLES["gtp-compare-rows"];
  const draft = GTP_TABLES["gtp-auto-values"];
  const costDiff = TENDER_TABLES["tq-costing-diff"];
  const compare = { openDocket, parts: partsOf(user), costing: { mayRun: mayEdit, table: { table: costDiff.name, machine: "FLOW", title: costDiff.title, columns: clientColumns(costDiff), defaultSort: costDiff.defaultSort, defaultSize: costDiff.defaultSize } }, auto: { table: draft.name, machine: "FLOW", title: draft.title, columns: clientColumns(draft), defaultSort: draft.defaultSort, defaultSize: draft.defaultSize }, mayWrite: mayWriteGtp(user), table: { table: diff.name, machine: "FLOW", title: diff.title, columns: clientColumns(diff), defaultSort: diff.defaultSort, defaultSize: diff.defaultSize } };
  const table = page.table === "tq-supply-history" || page.table === "tq-performance" ? <SupplyDeskTable table={page.table} options={options} user={user} /> : page.table === "tq-contract-gtp" ?<ContractGtpTable props={await tableProps(options)} mayWrite={mayWriteGtp(user)} /> : page.table === "tq-log-auction" ? <Suspense fallback={<Skeleton rows={8} />}><AuctionDesk tab={sp.tab} company={sp.company} from={sp.from} to={sp.to} /></Suspense> : mayEditRows ? <EnquiriesTable compare={compare} props={await tableProps(options)} assignees={await allocatedToOptions(db)} clear={CLEAR_EDIT} mayCost={can(user, "edit.settings")} belowStats={below} /> : enquiries ? <EnquiriesReadTable compare={compare} props={await tableProps(options)} belowStats={below} /> : <ServerTable {...options} />;
  return (
    <FlowFrame>
      {/* the rows' highlight colour on Enquiries (user, 16-Dec-26); contents: no box of its own */}
      <div className="contents" style={enquiries ? ({ "--row-tint": "var(--butter-surface)" } as CSSProperties) : undefined}>
      <FlowPage
        title={page.label}
        subtitle={<>{(await readPageSummaries(db))[summaryKey(page)] ?? page.summary}{stage === "logistics" && <LogisticsInfo />}</>}
        updated={(await deskFreshness(db, page.table)) || undefined}
        actions={enquiries || mayEdit || mayWrite || deskSheet(page.table) ? <>{deskSheet(page.table) && <JobButton label="Sync" busy="Syncing…" run={syncSheetAction.bind(null, page.table)} reload />}{enquiries && !user.own && <Link href="/enquiry/schedules" className="press inline-flex h-8 items-center rounded-lg bg-surface px-3 text-md font-medium text-ink edge hover:bg-hover">Purchase by item schedule</Link>}{mayWrite && <NewEnquiry />}{mayEdit && <><RefreshButton /><JobButton label="Cost pending" busy="Costing…" run={costPendingAction} /><JobButton label="Compare costings" busy="Comparing…" run={compareCostingsAction} /></>}</> : undefined}
      >
        {page.table === "tq-quotations" && <div className="mb-3"><DateBar path={`/${stage}/${slug}`} sp={sp} /></div>}
        {stage === "logistics" ? <LogisticsGate>{table}</LogisticsGate> : table}
      </FlowPage>
      </div>
    </FlowFrame>
  );
}

const ALL = "*";

const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
/** ?eFrom=&eTo= (enquiry date) and ?qFrom=&qTo= (quotation date) as the table's From / To bounds. */
function dateRanges(sp: Record<string, string | string[] | undefined>) {
  const r: Record<string, { ge?: string; le?: string }> = {};
  for (const [key, from, to] of [["enquiryDate", "eFrom", "eTo"], ["quotationDate", "qFrom", "qTo"]] as const) {
    const b = { ...(isDay(sp[from]) ? { ge: sp[from] as string } : {}), ...(isDay(sp[to]) ? { le: sp[to] as string } : {}) };
    if (b.ge || b.le) r[key] = b;
  }
  return r;
}

// Quick filters under the list's figures (user, 15-Dec-26): badges, each group one URL key, each choice a table filter.
const QUICK = [
  { key: "stage", label: "Stage", column: "stage" },
  { key: "type", label: "Enquiry type", column: "tenderPurchase" },
  { key: "basis", label: "Offer basis", column: "lineOfferBasis" },
  { key: "scope", label: "Lost / still scope", column: "lostStillScope" },
  { key: "holder", label: "Account holder", column: "accountHolder" },
  // the other columns that hold a choice (user, 16-Dec-26); free text (party, item, email ...) is searched in its column's own filter
  { key: "utility", label: "Location / utility", column: "utility" },
  { key: "reverse", label: "Reverse auction", column: "reverseAuction" },
  { key: "gtp", label: "GTP", column: "lineGtp" },
  { key: "realGtp", label: "Real GTP", column: "realGtp" },
  { key: "compareGtp", label: "Compare GTP", column: "compareGtp" },
  { key: "csd", label: "CSD", column: "lineCsd" },
  { key: "autoCsd", label: "Auto CSD", column: "csdDims" },
  { key: "realCsd", label: "Real CSD", column: "realCsd" },
  { key: "dd", label: "Drum drawing", column: "lineDd" },
  { key: "realDd", label: "Real drum drawing", column: "realDd" },
  { key: "gap", label: "Compare costing", column: "costingGap" },
] as const;
type QuickKey = (typeof QUICK)[number]["key"];
const quickPicks = (sp: Record<string, string | string[] | undefined>) =>
  Object.fromEntries(QUICK.map((q) => [q.key, typeof sp[q.key] === "string" ? (sp[q.key] as string) : null])) as Record<QuickKey, string | null>;
const quickFilters = (picks: Record<QuickKey, string | null>) =>
  Object.fromEntries(QUICK.filter((q) => picks[q.key] != null).map((q) => [q.column, [picks[q.key]!]]));

async function QuickFilters({ path, sp, picks, own, open, part }: { own: string | null; /** the one part of a person given only one: his dockets are those with lines of it */ part: "C" | "CO" | null; /** the columns this reader has */ open: Set<string>; path: string; sp: Record<string, string | string[] | undefined>; picks: Record<QuickKey, string | null> }) {
  // counts over every live docket (the table's own filters show counts under the filters in use); over his own for a person kept to them
  const mine = (own ? ` AND btrim(e.docket_no) IN ${ownDocketsText("$1")}` : "") + (part ? ` AND NOT (EXISTS (SELECT 1 FROM enquiry_item pl WHERE pl.docket_no = e.docket_no AND pl.deleted_at IS NULL AND pl.part = '${part === "C" ? "CO" : "C"}') AND NOT EXISTS (SELECT 1 FROM enquiry_item pl WHERE pl.docket_no = e.docket_no AND pl.deleted_at IS NULL AND pl.part = '${part === "C" ? "C" : "CO"}'))` : "");
  const { rows } = await prismaDb(db).query(`
    WITH d AS (
      SELECT e.docket_no,
             CASE WHEN nullif(btrim(e.quotation_no), '') IS NOT NULL THEN 'Quoted'
                  WHEN EXISTS (SELECT 1 FROM costing_run cr WHERE cr.docket_no = e.docket_no) THEN 'Costed, not quoted' ELSE 'Not costed' END AS stage,
             nullif(btrim(e.enquiry_category), '') AS type,
             CASE WHEN nullif(btrim(t."contractNo"), '') IS NOT NULL THEN 'Awarded' ELSE nullif(btrim(t."LostStillScope"), '') END AS scope,
             nullif(btrim(e.account_holder), '') AS holder,
             nullif(btrim(e.utility), '') AS utility, t."reverseAuctionApplicable" AS reverse,
             ${DOC_STATES.realGtp} AS "realGtp", ${DOC_STATES.compareGtp} AS "compareGtp", ${DOC_STATES.csdDims} AS "autoCsd", ${DOC_STATES.realCsd} AS "realCsd", ${DOC_STATES.realDd} AS "realDd", ${DOC_STATES.gap} AS gap
        FROM enquiry e LEFT JOIN "SmartsheetTender" t ON t."docketNumber" = btrim(e.docket_no) WHERE e.deleted_at IS NULL${mine}),
    l AS (
      SELECT DISTINCT i.docket_no, x.k, x.v FROM enquiry_item i JOIN enquiry e ON e.docket_no = i.docket_no AND e.deleted_at IS NULL
       CROSS JOIN LATERAL (VALUES ('basis', coalesce(i.offer_basis, 'FIRM')), ('gtp', CASE WHEN ${requiredSql("GTP")} THEN 'Required' ELSE 'Not required' END),
         ('csd', CASE WHEN ${requiredSql("CSD")} THEN 'Required' ELSE 'Not required' END), ('dd', CASE WHEN ${requiredSql("DD")} THEN 'Required' ELSE 'Not required' END)) x(k, v)
       WHERE i.deleted_at IS NULL${mine})
    SELECT 'stage' AS k, stage AS v, count(*)::int AS n FROM d WHERE stage IS NOT NULL GROUP BY 2
    UNION ALL SELECT 'type', coalesce(type, ''), count(*)::int FROM d GROUP BY 2
    UNION ALL SELECT 'scope', coalesce(scope, ''), count(*)::int FROM d GROUP BY 2
    UNION ALL SELECT 'holder', coalesce(holder, ''), count(*)::int FROM d GROUP BY 2
    UNION ALL SELECT x.k, coalesce(x.v, ''), count(*)::int FROM d CROSS JOIN LATERAL (VALUES ('utility', utility), ('reverse', reverse), ('realGtp', "realGtp"), ('compareGtp', "compareGtp"),
      ('autoCsd', "autoCsd"), ('realCsd', "realCsd"), ('realDd', "realDd"), ('gap', gap)) x(k, v) GROUP BY 1, 2
    UNION ALL SELECT k, v, count(*)::int FROM l GROUP BY 1, 2`, own ? [own] : []);
  const href = (key: QuickKey, value: string | null) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && k !== key) q.set(k, v);
    if (value != null) q.set(key, value);
    const s = q.toString();
    return s ? `${path}?${s}` : path;
  };
  const ORDER: Record<string, string[]> = { stage: ["Not costed", "Costed, not quoted", "Quoted"], type: ["Laser Tender", "Purchase", "Tender", "Budgetary", "Bugetary"], basis: ["FIRM", "VARIABLE"] };
  const { unallocated, people } = own ? { unallocated: 0, people: [] } : await readAssignedCounts(prismaDb(db));
  const personHref = (v: string | null) => href("allocatedTo" as QuickKey, v);
  const groups: QuickGroup[] = [
    ...(own ? [] : [{
      key: "allocatedTo", label: "Assigned to", current: typeof sp.allocatedTo === "string" ? sp.allocatedTo : ALL,
      options: [{ value: ALL, label: "All", href: personHref(null) }, { value: "", label: "Unallocated", count: unallocated, href: personHref("") },
        ...people.map((p) => ({ value: p.name, label: p.name, count: p.count, href: personHref(p.name) }))],
    }]),
    ...QUICK.filter((g) => open.has(g.column)).map((g) => {
      const opts = (rows as { k: string; v: string; n: number }[]).filter((r) => r.k === g.key);
      const order = ORDER[g.key];
      opts.sort((a, b) => (order ? (order.indexOf(a.v) + 1 || 99) - (order.indexOf(b.v) + 1 || 99) : 0) || b.n - a.n || a.v.localeCompare(b.v));
      return { key: g.key, label: g.label, current: picks[g.key] ?? ALL,
        options: [{ value: ALL, label: "All", href: href(g.key, null) }, ...opts.map((o) => ({ value: o.v, label: o.v || "Blank", count: o.n, href: href(g.key, o.v) }))] };
    }),
  ];
  return <QuickSelects groups={groups} path={path} {...dateParts(sp)} />;
}

function dateParts(sp: Record<string, string | string[] | undefined>) {
  const dates = Object.fromEntries(["eFrom", "eTo", "qFrom", "qTo"].map((k) => [k, isDay(sp[k]) ? (sp[k] as string) : ""]));
  const keep = Object.fromEntries(Object.entries(sp).filter(([k, v]) => typeof v === "string" && !(k in dates)) as [string, string][]);
  return { dates, keep };
}

/** Quotation history (Puja, 15-Dec-26): From / To of enquiry date and quotation date above the list. */
function DateBar({ path, sp }: { path: string; sp: Record<string, string | string[] | undefined> }) {
  return <QuickSelects groups={[]} path={path} {...dateParts(sp)} />;
}

/** laser-tender app/enquiries/new/page.tsx, as a dialog: the form; on create it opens the new docket's edit page (EnquiryForm). */
function NewEnquiry() {
  return (
    <SettingsSheet title="New enquiry" label="New enquiry" icon={<Plus className="size-3.5" aria-hidden />}>
      {/* laser-tender app/enquiries/new/page.tsx:33-36, reworded: the mirror to Smartsheet (its sync/mirror_to_smartsheet.ts) is not ported */}
      <p className="mb-4 text-label text-ink-2">
        The enquiry gets its docket number from the app: the next number in the Smartsheet series with the suffix -A (for example ENQ-22484-25-26-A).
        During the parallel run the team also enters it in Smartsheet; that ENQ number is then shown beside it as the parallel docket.
      </p>
      <NewEnquiryForm />
    </SettingsSheet>
  );
}


/** A desk's own address (/enquiry, /contract, …) opens its first page. */
export const firstPage = (stage: TenderStage) => `/${stage}/${TENDER_PAGES.find((p) => p.stage === stage)!.slug}`;
