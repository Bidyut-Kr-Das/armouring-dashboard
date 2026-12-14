import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { FlowPage } from "@/components/flow/page";
import { tableProps } from "@/components/table/server-table";
import type { ServerDataTableProps } from "@/components/table/server-data-table";
import { NotConnected } from "@/components/ui/not-connected";
import { SHEETS } from "@/lib/gtp/auto/sources";
import { mayWriteGtp, NO_GTP_WRITE } from "@/lib/gtp/desk";
import { GTP_TABLES } from "@/lib/tables/defs-gtp";
import { requireFlowUser } from "../flow/_auth";
import { FlowFrame } from "../flow/_frame";
import { GtpTable } from "./_table";

// The GTP page: the Laser GTP Generation Dashboard (laser-gtp-generation app/page.tsx), merged 14-Dec-26. One row per
// docket on the shared table (lib/tables/defs-gtp.ts); the row's buttons are in ./_table.tsx, its writes in
// lib/gtp/desk.ts. Signed-in users read; uploading, AUTO GTP, generating and the review mails need the edit.gtp right.
export const metadata = { title: "GTP" };
export const instant = false;

const sheetLink = (id: string) => `https://docs.google.com/spreadsheets/d/${id}`;
const a = "font-medium text-accent-ink hover:underline";

/** Where an AUTO GTP draft gets each value and the rules it follows (lib/gtp/auto/sources.ts, draft.ts, run.ts), said on the page (user, 14-Dec-26). */
function Sources() {
  const sheet = (s: { id: string; tab: string; keyCol: string }, label: string, by: string) => (
    <li>
      <a className={a} href={sheetLink(s.id)} target="_blank" rel="noopener noreferrer">
        {label}
      </a>{" "}
      (Google Sheet, tab &ldquo;{s.tab}&rdquo;): the rows whose column {s.keyCol} is {by}.
    </li>
  );
  return (
    <details open className="rounded-control border border-line bg-surface px-4 py-3 text-label text-ink-2">
      <summary className="cursor-pointer font-medium text-ink">Data sources and rules of the GTP</summary>
      <div className="mt-3 grid gap-4 lg:grid-cols-2">
        <div>
          <p className="font-medium text-ink">Where the data comes from (all read only)</p>
          <ol className="mt-1 list-decimal space-y-1 pl-5">
            <li>Dockets (docket, utility, party, project ref, tender no.): the Enquiries of this dashboard, which come from the Smartsheet &ldquo;Sales Enquiry 3&rdquo;.</li>
            <li>Items of the docket: the Smartsheets named &ldquo;SALES ENQUIRY ITEM LIST ERP n&rdquo; (ERP 2 to ERP 11), searched by docket number, newest list first.</li>
            {sheet(SHEETS.specMaster, "Specification Master", "the item's ERP name")}
            {sheet(SHEETS.bom, "MASTER BOM", "the item's ERP code")}
            {sheet(SHEETS.typeTest, "Type tests available", "the item's ERP code")}
            <li>Factory BOM (drum and packing length actually used): the SFG data API, &ldquo;load_bom_data&rdquo;. If it cannot be reached the draft goes on without it.</li>
            <li>Tender papers: the files attached to the docket&apos;s row in Sales Enquiry 3, the files of its enquiry mails, and what the Tenders and Match Emails apps hold for the docket. An app that does not answer is noted and skipped.</li>
            <li>Real GTP column: the files attached in Sales Enquiry 3, opened from Smartsheet when clicked.</li>
            <li>Excel Files column: the workbooks uploaded on this page; &ldquo;Generate&rdquo; builds the GTP from them, or from the AUTO draft.</li>
          </ol>
        </div>
        <div>
          <p className="font-medium text-ink">Rules an AUTO GTP draft follows</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            <li>Every value carries its source: Tender, ERP, Specification Master, BOM, SFG, Type test or a fixed constant.</li>
            <li>A value with no source is left blank and counted as Missing. Nothing is invented.</li>
            <li>A value that has a source but needs a person&apos;s check is Flagged, with the reason.</li>
            <li>Standard, core identification, marking and drum length are taken from the tender when the tender states them.</li>
            <li>A requirement read from a tender by the AI is kept with its file, page, clause and the words quoted, so it can be opened and checked.</li>
            <li>A Specification Master row of another utility may be used, and is flagged as such.</li>
            <li>When the tender gives the client&apos;s own blank GTP format, its rows and their order are followed.</li>
            <li>Values stay as text exactly as the source has them: units, decimals and symbols are not changed.</li>
            <li>A scanned PDF cannot be read (no OCR): it is listed and flagged, not guessed.</li>
            <li>A docket item gets no GTP and is listed as skipped, with the reason, when it is marked DUPLICATE ITEM, has no ERP item proposed, or is noted as NO ERP CODE / NOT OUR PRODUCT.</li>
            <li>Nothing is mailed by itself: review, approval and the client mail each need a person&apos;s click.</li>
          </ul>
        </div>
      </div>
    </details>
  );
}

export default async function GtpPage() {
  await connection();
  const user = await requireFlowUser("/gtp");
  const mayWrite = mayWriteGtp(user);
  // Read fresh on every view (`def`, not the cached `name`): a run's progress and a review step must show at once.
  let table: ServerDataTableProps | null = null;
  try {
    table = await tableProps({ def: GTP_TABLES["gtp-dockets"], machineCode: "FLOW", plant: "kgp" });
  } catch (e) {
    unstable_rethrow(e);
    console.error("[GTP] list not read:", e);
  }
  return (
    <FlowFrame>
      <FlowPage
        title="GTP"
        subtitle="Guaranteed Technical Particulars, one row per enquiry docket: upload the Excel sheets or run AUTO GTP, generate the DOCX or PDF, mail it for review, approve it, and mail the approved PDF to the client."
      >
        <Sources />
        {/* shortcut: the notes below are the known gaps of the merge (14-Dec-26); drop each when it is closed. */}
        <ul className="list-disc space-y-1 pl-5 text-label text-ink-2">
          {!mayWrite && <li>{NO_GTP_WRITE}</li>}
          <li>New dockets and the Real GTP file list come with the daily tender refresh; there is no Sync button here.</li>
          <li>Orientation and the Excel / Auto choice are kept in this browser only, so the Orientation filter always reads Portrait.</li>
          <li>Files uploaded in the old GTP app still open from Google Drive; files uploaded here are kept in the dashboard&apos;s private store.</li>
          <li>AUTO GTP has up to 5 minutes per run. A run that needs longer shows Failed after 10 minutes: start it again (what the AI already read is kept).</li>
        </ul>
        {table ? (
          <GtpTable props={table} mayWrite={mayWrite} sender={user.name ?? ""} />
        ) : (
          <NotConnected message="The GTP list could not be read. If the GTP tables are not in this database yet, the GTP migration (20261214180000_gtp) has to be applied first.">
            Nothing else in the dashboard reads these tables, so the other pages are not affected.
          </NotConnected>
        )}
      </FlowPage>
    </FlowFrame>
  );
}
