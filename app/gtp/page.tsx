import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { FlowPage } from "@/components/flow/page";
import { tableProps } from "@/components/table/server-table";
import type { ServerDataTableProps } from "@/components/table/server-data-table";
import { NotConnected } from "@/components/ui/not-connected";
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
