import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { FlowPage, LinkSwitch } from "@/components/flow/page";
import { SettingsSheet } from "@/components/ui/sheet";
import { ServerTable, tableProps, type TableOptions } from "@/components/table/server-table";
import { CLEAR_EDIT } from "@/lib/tables/defs-tender";
import { allocatedToOptions } from "@/lib/tender/enquiry-detail";
import { readAssignedCounts } from "@/lib/tender/enquiry-edit";
import { prismaDb } from "@/lib/tender/sql";
import { EnquiriesReadTable, EnquiriesTable } from "./_tables";
import { NewEnquiryForm } from "./_form";
import { mayWriteEnquiry } from "./_access";
import type { TableName } from "@/lib/tables/defs";
import { TENDER_PAGES, tenderPage, type TenderStage } from "@/lib/tender/pages";
import { requireFlowUser } from "../flow/_auth";
import { FlowFrame } from "../flow/_frame";
import { can } from "@/lib/access/roles";
import { AllocateButton, JobButton, RefreshButton } from "./docket/_edit";
import { compareCostingsAction, costPendingAction } from "./docket/actions";
import { db } from "@/lib/db";
import { readPageSummaries, summaryKey } from "@/lib/tender/page-summary";
import { LogisticsGate } from "../logistics/_gate";
import { deskFreshness } from "@/lib/tender/sync/freshness";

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
  if (stage === "enquiry" && slug !== "enquiries") redirect("/enquiry/enquiries");
  const sp = await searchParams;
  const { status, allocatedTo } = sp;
  const quick = quickPicks(sp);
  const user = await requireFlowUser(`/${stage}/${slug}`);
  if (page.roles && !page.roles.includes(user.role ?? "")) notFound(); // e.g. Asset: the roles that may view everything
  // The enquiry list (laser-tender home): a row opens its docket page; "Refresh data" and "Allocate tender" for those who may edit enquiries.
  const enquiries = page.table === "tq-enquiries";
  const mayEdit = enquiries && (can(user, "edit.enquiry") || can(user, "edit.tender"));
  // The editable cells of the list: also the "user" role (Puja, 15-Dec-26); viewer stays read only.
  const mayEditRows = mayEdit || (enquiries && can(user, "edit.enquiryRows"));
  const options: TableOptions = {
    name: page.table as TableName,
    machineCode: "FLOW",
    plant: "kgp",
    // ?allocatedTo= (the "Assigned tenders by person" links below): one person's enquiries; empty = the unallocated ones
    initialFilters: typeof status === "string" && status ? { status: [status] }
      : enquiries ? { ...(typeof allocatedTo === "string" ? { allocatedTo: [allocatedTo] } : {}), ...quickFilters(quick) } : undefined,
    rowLink: enquiries ? { path: "/enquiry/docket", key: "docketNumber" } : undefined,
  };
  // Those who may edit edit in the rows, as in laser-tender's list; everyone else reads the same table.
  // "Draft costing" on the rows needs the right the costing actions ask for (app/quotation/costing/[docket]/actions.ts): the admin, who may also edit.
  const mayWrite = enquiries && mayWriteEnquiry(user);
  const below = enquiries ? <QuickFilters path={`/${stage}/${slug}`} sp={sp} picks={quick} /> : null;
  const table = mayEditRows ? <EnquiriesTable props={await tableProps(options)} assignees={await allocatedToOptions(db)} clear={CLEAR_EDIT} mayCost={can(user, "edit.settings")} belowStats={below} /> : enquiries ? <EnquiriesReadTable props={await tableProps(options)} belowStats={below} /> : <ServerTable {...options} />;
  return (
    <FlowFrame>
      <FlowPage
        title={page.label}
        subtitle={(await readPageSummaries(db))[summaryKey(page)] ?? page.summary}
        updated={(await deskFreshness(db, page.table)) || undefined}
        actions={enquiries || mayEdit || mayWrite ? <>{enquiries && <a href="/enquiry/schedules" className="press inline-flex h-8 items-center rounded-lg bg-surface px-3 text-md font-medium text-ink edge hover:bg-hover">Purchase by item schedule</a>}{mayWrite && <NewEnquiry />}{mayEdit && <><RefreshButton /><AllocateButton /><JobButton label="Cost pending" busy="Costing…" run={costPendingAction} /><JobButton label="Compare costings" busy="Comparing…" run={compareCostingsAction} /></>}</> : undefined}
      >
        {enquiries && <AssignedTenders path={`/${stage}/${slug}`} current={typeof allocatedTo === "string" ? allocatedTo : ALL} />}
        {stage === "logistics" ? <LogisticsGate>{table}</LogisticsGate> : table}
      </FlowPage>
    </FlowFrame>
  );
}

const ALL = "*";

// Quick filters under the list's figures (user, 15-Dec-26): badges, each group one URL key, each choice a table filter.
const QUICK = [
  { key: "stage", label: "Stage", column: "stage" },
  { key: "type", label: "Enquiry type", column: "tenderPurchase" },
  { key: "basis", label: "Offer basis", column: "lineOfferBasis" },
  { key: "scope", label: "Lost / still scope", column: "lostStillScope" },
  { key: "holder", label: "Account holder", column: "accountHolder" },
] as const;
type QuickKey = (typeof QUICK)[number]["key"];
const quickPicks = (sp: Record<string, string | string[] | undefined>) =>
  Object.fromEntries(QUICK.map((q) => [q.key, typeof sp[q.key] === "string" ? (sp[q.key] as string) : null])) as Record<QuickKey, string | null>;
const quickFilters = (picks: Record<QuickKey, string | null>) =>
  Object.fromEntries(QUICK.filter((q) => picks[q.key] != null).map((q) => [q.column, [picks[q.key]!]]));

async function QuickFilters({ path, sp, picks }: { path: string; sp: Record<string, string | string[] | undefined>; picks: Record<QuickKey, string | null> }) {
  // counts over every live docket (the table's own filters show counts under the filters in use)
  const { rows } = await prismaDb(db).query(`
    WITH d AS (
      SELECT e.docket_no,
             CASE WHEN nullif(btrim(e.quotation_no), '') IS NOT NULL THEN 'Quoted'
                  WHEN EXISTS (SELECT 1 FROM costing_run cr WHERE cr.docket_no = e.docket_no) THEN 'Costed, not quoted' ELSE 'Not costed' END AS stage,
             nullif(btrim(e.enquiry_category), '') AS type,
             CASE WHEN nullif(btrim(t."contractNo"), '') IS NOT NULL THEN 'Awarded' ELSE nullif(btrim(t."LostStillScope"), '') END AS scope,
             nullif(btrim(e.account_holder), '') AS holder,
             ARRAY(SELECT DISTINCT coalesce(i.offer_basis, 'FIRM') FROM enquiry_item i WHERE i.docket_no = e.docket_no AND i.deleted_at IS NULL) AS bases
        FROM enquiry e LEFT JOIN "SmartsheetTender" t ON t."docketNumber" = btrim(e.docket_no) WHERE e.deleted_at IS NULL)
    SELECT 'stage' AS k, stage AS v, count(*)::int AS n FROM d WHERE stage IS NOT NULL GROUP BY 2
    UNION ALL SELECT 'type', coalesce(type, ''), count(*)::int FROM d GROUP BY 2
    UNION ALL SELECT 'scope', coalesce(scope, ''), count(*)::int FROM d GROUP BY 2
    UNION ALL SELECT 'holder', coalesce(holder, ''), count(*)::int FROM d GROUP BY 2
    UNION ALL SELECT 'basis', b, count(*)::int FROM d, unnest(bases) b GROUP BY 2`);
  const href = (key: QuickKey, value: string | null) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && k !== key) q.set(k, v);
    if (value != null) q.set(key, value);
    const s = q.toString();
    return s ? `${path}?${s}` : path;
  };
  const ORDER: Record<string, string[]> = { stage: ["Not costed", "Costed, not quoted", "Quoted"], type: ["Laser Tender", "Purchase", "Tender", "Budgetary", "Bugetary"], basis: ["FIRM", "VARIABLE"] };
  return (
    <>
      {QUICK.map((g) => {
        const opts = (rows as { k: string; v: string; n: number }[]).filter((r) => r.k === g.key);
        const order = ORDER[g.key];
        opts.sort((a, b) => (order ? (order.indexOf(a.v) + 1 || 99) - (order.indexOf(b.v) + 1 || 99) : 0) || b.n - a.n || a.v.localeCompare(b.v));
        if (!opts.length) return null;
        return (
          <LinkSwitch
            key={g.key}
            label={g.label}
            current={picks[g.key] ?? ALL}
            options={[{ value: ALL, label: "All", href: href(g.key, null) }, ...opts.map((o) => ({ value: o.v, label: o.v || "Blank", count: o.n, href: href(g.key, o.v) }))]}
          />
        );
      })}
    </>
  );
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

/**
 * laser-tender app/page.tsx:1143-1183 "Assigned tenders by person": how many enquiries each person has, and the unallocated ones;
 * a click opens the list on that person. There the counts followed the list's other filters; here they are over every enquiry
 * (the Allocated To filter of the table has the counts under the filters in use).
 */
async function AssignedTenders({ path, current }: { path: string; current: string }) {
  const { unallocated, people } = await readAssignedCounts(prismaDb(db));
  const option = (value: string, label: string, count: number) => ({ value, label, count, href: `${path}?allocatedTo=${encodeURIComponent(value)}` });
  return (
    <LinkSwitch
      label="Assigned tenders by person"
      current={current}
      options={[{ value: ALL, label: "All", href: path }, option("", "Unallocated", unallocated), ...people.map((p) => option(p.name, p.name, p.count))]}
    />
  );
}

/** A desk's own address (/enquiry, /contract, …) opens its first page. */
export const firstPage = (stage: TenderStage) => `/${stage}/${TENDER_PAGES.find((p) => p.stage === stage)!.slug}`;
