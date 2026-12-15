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
import { AllocateButton, RefreshButton } from "./docket/_edit";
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
  if (!page) notFound();
  // The enquiry desk is one page, Enquiries: a docket's items, documents, PV terms and mails are in its row's dropdown (user, 15-Dec-26).
  if (stage === "enquiry" && slug !== "enquiries") redirect("/enquiry/enquiries");
  const { status, allocatedTo } = await searchParams;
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
    initialFilters: typeof status === "string" && status ? { status: [status] } : enquiries && typeof allocatedTo === "string" ? { allocatedTo: [allocatedTo] } : undefined,
    rowLink: enquiries ? { path: "/enquiry/docket", key: "docketNumber" } : undefined,
  };
  // Those who may edit edit in the rows, as in laser-tender's list; everyone else reads the same table.
  // "Draft costing" on the rows needs the right the costing actions ask for (app/quotation/costing/[docket]/actions.ts): the admin, who may also edit.
  const mayWrite = enquiries && mayWriteEnquiry(user);
  const table = mayEditRows ? <EnquiriesTable props={await tableProps(options)} assignees={await allocatedToOptions(db)} clear={CLEAR_EDIT} mayCost={can(user, "edit.settings")} /> : enquiries ? <EnquiriesReadTable props={await tableProps(options)} /> : <ServerTable {...options} />;
  return (
    <FlowFrame>
      <FlowPage
        title={page.label}
        subtitle={(await readPageSummaries(db))[summaryKey(page)] ?? page.summary}
        updated={(await deskFreshness(db, page.table)) || undefined}
        actions={mayEdit || mayWrite ? <>{mayWrite && <NewEnquiry />}{mayEdit && <><RefreshButton /><AllocateButton /></>}</> : undefined}
      >
        {enquiries && <AssignedTenders path={`/${stage}/${slug}`} current={typeof allocatedTo === "string" ? allocatedTo : ALL} />}
        {stage === "logistics" ? <LogisticsGate>{table}</LogisticsGate> : table}
      </FlowPage>
    </FlowFrame>
  );
}

const ALL = "*";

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
