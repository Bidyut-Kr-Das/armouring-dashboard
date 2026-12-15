import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { CircleSlash, Database, Equal, FileSpreadsheet, FileText, Flag, Inbox, Link2, ListChecks, MailCheck, ScanLine } from "lucide-react";
import { FlowPage } from "@/components/flow/page";
import { tableProps } from "@/components/table/server-table";
import type { ServerDataTableProps } from "@/components/table/server-data-table";
import { NotConnected } from "@/components/ui/not-connected";
import { SHEETS } from "@/lib/gtp/auto/sources";
import { mayWriteGtp, NO_GTP_WRITE } from "@/lib/gtp/desk";
import { REAL_GTP_SHEET } from "@/lib/gtp/real-sheet";
import { clientColumns } from "@/lib/tables/defs";
import { GTP_TABLES } from "@/lib/tables/defs-gtp";
import { requireFlowUser } from "../flow/_auth";
import { FlowFrame } from "../flow/_frame";
import type { AutoTable } from "./_preview";
import { ReloadRealGtps } from "./_reload";
import { GtpTable } from "./_table";

// The GTP page: the Laser GTP Generation Dashboard (laser-gtp-generation app/page.tsx), merged 14-Dec-26. One row per
// docket on the shared table (lib/tables/defs-gtp.ts); the row's buttons are in ./_table.tsx, its writes in
// lib/gtp/desk.ts. Signed-in users read; uploading, AUTO GTP, generating and the review mails need the edit.gtp right.
export const metadata = { title: "GTP" };
export const instant = false;

const sheetLink = (id: string) => `https://docs.google.com/spreadsheets/d/${id}`;

/**
 * Where a GTP gets its data and the rules an AUTO GTP draft follows (lib/gtp/auto/sources.ts, draft.ts, run.ts), as short cards above
 * the table (user, 14-Dec-26). Keep each card to one line of title and one of text.
 */
function Sources() {
  const sources: { icon: typeof Database; title: string; text: string; href?: string }[] = [
    { icon: Inbox, title: "Dockets", text: "From Enquiries (Smartsheet Sales Enquiry 3)." },
    { icon: ListChecks, title: "Items", text: "Smartsheet item lists ERP 2 to 11, found by docket." },
    { icon: FileSpreadsheet, title: "Specification Master", text: "Matched by the item's ERP name.", href: sheetLink(SHEETS.specMaster.id) },
    { icon: FileSpreadsheet, title: "Master BOM", text: "Matched by the item's ERP code.", href: sheetLink(SHEETS.bom.id) },
    { icon: FileSpreadsheet, title: "Type tests", text: "Matched by the item's ERP code.", href: sheetLink(SHEETS.typeTest.id) },
    { icon: Database, title: "Factory BOM", text: "Drum and packing length actually used (SFG)." },
    { icon: FileText, title: "Tender papers", text: "Docket attachments, enquiry mails, Tenders app." },
    { icon: FileSpreadsheet, title: "Real GTPs", text: "Drive links in the GTP sheet, by docket.", href: sheetLink(REAL_GTP_SHEET) },
  ];
  const rules: { icon: typeof Database; title: string; text: string }[] = [
    { icon: Link2, title: "Every value has a source", text: "Tender, ERP, Spec Master, BOM, SFG or Type test." },
    { icon: CircleSlash, title: "No source, no value", text: "It is left blank. Nothing is made up." },
    { icon: Flag, title: "Unsure is flagged", text: "A value that needs a check says why." },
    { icon: FileText, title: "Tender comes first", text: "Standard, core identification, marking, drum length." },
    { icon: ListChecks, title: "Client format is followed", text: "Its rows, in its order." },
    { icon: Equal, title: "Values are not changed", text: "Units and decimals stay as in the source." },
    { icon: ScanLine, title: "Scanned PDFs are not read", text: "They are listed and flagged." },
    { icon: MailCheck, title: "Nothing is mailed by itself", text: "Review, approval and client mail need a click." },
  ];
  const card = "flex items-start gap-2 rounded-control border border-line bg-surface px-2.5 py-2";
  const Card = ({ icon: Icon, title, text, href }: (typeof sources)[number]) => {
    const inner = (
      <>
        <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-accent-ink" />
        <span className="min-w-0">
          <span className="block text-label font-medium text-ink">
            {title}
            {href && <span aria-hidden> ↗</span>}
          </span>
          <span className="block text-caption text-ink-2">{text}</span>
        </span>
      </>
    );
    return href ? (
      <a href={href} target="_blank" rel="noopener noreferrer" className={`${card} hover:border-ink-3`}>
        {inner}
        <span className="sr-only"> (opens the sheet in a new tab)</span>
      </a>
    ) : (
      <div className={card}>{inner}</div>
    );
  };
  // One row of cards per group on a wide screen, so the table below keeps most of the window (user, 14-Dec-26).
  const grid = "mt-1.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-8";
  return (
    <section aria-label="Data sources and rules of the GTP" className="space-y-3">
      <div>
        <h2 className="text-label font-semibold text-ink">Where the data comes from</h2>
        <div className={grid}>{sources.map((c) => <Card key={c.title} {...c} />)}</div>
      </div>
      <div>
        <h2 className="text-label font-semibold text-ink">Rules of an AUTO GTP</h2>
        <div className={grid}>{rules.map((c) => <Card key={c.title} {...c} />)}</div>
      </div>
    </section>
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
  // The AUTO GTP table of the preview window: its first page is asked for when a preview is opened (./_preview.tsx).
  // The same for the rows of the Compare window (./_compare.tsx).
  const side = (def: (typeof GTP_TABLES)["gtp-auto-values" | "gtp-compare-rows"]): AutoTable => ({ table: def.name, machine: "FLOW", title: def.title, columns: clientColumns(def), defaultSort: def.defaultSort, defaultSize: def.defaultSize });
  const auto = side(GTP_TABLES["gtp-auto-values"]);
  const compare = side(GTP_TABLES["gtp-compare-rows"]);
  return (
    <FlowFrame>
      <FlowPage
        title="GTP"
        subtitle="Guaranteed Technical Particulars, one row per enquiry docket: upload the Excel sheets or run AUTO GTP, generate the DOCX or PDF, mail it for review, approve it, and mail the approved PDF to the client."
        actions={mayWrite ? <ReloadRealGtps /> : undefined}
      >
        <Sources />
        {!mayWrite && <p className="text-label text-ink-2">{NO_GTP_WRITE}</p>}
        {table ? (
          <GtpTable props={table} auto={auto} compare={compare} mayWrite={mayWrite} sender={user.name ?? ""} />
        ) : (
          <NotConnected message="The GTP list could not be read. If the GTP tables are not in this database yet, the GTP migration (20261214180000_gtp) has to be applied first.">
            Nothing else in the dashboard reads these tables, so the other pages are not affected.
          </NotConnected>
        )}
      </FlowPage>
    </FlowFrame>
  );
}
