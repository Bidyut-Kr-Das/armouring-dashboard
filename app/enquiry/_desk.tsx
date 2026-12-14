import { connection } from "next/server";
import { notFound } from "next/navigation";
import { FlowPage } from "@/components/flow/page";
import { ServerTable, tableProps, type TableOptions } from "@/components/table/server-table";
import { CLEAR_EDIT } from "@/lib/tables/defs-tender";
import { allocatedToOptions } from "@/lib/tender/enquiry-detail";
import { EnquiriesTable } from "./_tables";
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
  const user = await requireFlowUser(`/${stage}/${slug}`);
  if (page.roles && !page.roles.includes(user.role ?? "")) notFound(); // e.g. Asset: the roles that may view everything
  const status = (await searchParams).status;
  // The enquiry list (laser-tender home): a row opens its docket page; "Refresh data" and "Allocate tender" for those who may edit enquiries.
  const enquiries = page.table === "tq-enquiries";
  const mayEdit = enquiries && (can(user, "edit.enquiry") || can(user, "edit.tender"));
  const options: TableOptions = {
    name: page.table as TableName,
    machineCode: "FLOW",
    plant: "kgp",
    initialFilters: typeof status === "string" && status ? { status: [status] } : undefined,
    rowLink: enquiries ? { path: "/enquiry/docket", key: "docketNumber" } : undefined,
  };
  // Those who may edit enquiries edit in the rows, as in laser-tender's list; everyone else reads the same table.
  // "Draft costing" on the rows needs the right the costing actions ask for (app/quotation/costing/[docket]/actions.ts): the admin, who may also edit.
  const table = mayEdit ? <EnquiriesTable props={await tableProps(options)} assignees={await allocatedToOptions(db)} clear={CLEAR_EDIT} mayCost={can(user, "edit.settings")} /> : <ServerTable {...options} />;
  return (
    <FlowFrame>
      <FlowPage title={page.label} subtitle={(await readPageSummaries(db))[summaryKey(page)] ?? page.summary} updated={(await deskFreshness(db, page.table)) || undefined} actions={mayEdit ? <><RefreshButton /><AllocateButton /></> : undefined}>
        {stage === "logistics" ? <LogisticsGate>{table}</LogisticsGate> : table}
      </FlowPage>
    </FlowFrame>
  );
}

/** A desk's own address (/enquiry, /contract, …) opens its first page. */
export const firstPage = (stage: TenderStage) => `/${stage}/${TENDER_PAGES.find((p) => p.stage === stage)!.slug}`;
