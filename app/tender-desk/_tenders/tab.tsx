import { auth } from "@/auth";
import { tableProps } from "@/components/table/server-table";
import { canWrite, isDeveloper } from "@/lib/access/pages";
import { db } from "@/lib/db";
import { TENDER_DESK } from "@/lib/tender-desk/pages";
import type { TableName } from "@/lib/tables/defs";
import { TendersTable, type TenderMode } from "./table";
import { UploadMenu } from "./upload";

/** Today in India, YYYY-MM-DD. */
const todayIst = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

/**
 * The deadline window each page opens on, as the source did (use-pre-participation.ts deadlineSeed; Find hid past deadlines):
 * the reader clears it in the Deadline filter.
 */
const START: Record<TenderMode, () => { ge?: string; le?: string } | null> = {
  find: () => null, // Find shows every tender (user, 19-Dec-26)
  approval: () => ({ ge: todayIst() }),
  home: () => null,
  notParticipated: () => ({ le: todayIst() }),
  postParticipation: () => ({ ge: "2026-01-01" }),
  quotationPending: () => ({ ge: "2026-01-01" }),
};

/** One tender desk tab: a tx- table of lib/tables/defs-tx-tenders.ts, editable for whoever may change /tender-desk. */
export async function tendersTab(name: TableName, mode: TenderMode, who?: string) {
  const user = (await auth())?.user;
  const mayWrite = canWrite(user, TENDER_DESK);
  const people = mayWrite && (mode === "find" || mode === "approval") ? (await db.association.findMany({ select: { name: true }, orderBy: { name: "asc" } })).map((a) => a.name) : [];
  // A person's badge (./allocated.tsx) opens the table on their tenders; on Find, the open ones the badge counts.
  const range = mode === "find" && who ? { ge: todayIst() } : START[mode]();
  const props = await tableProps({ name, machineCode: "FLOW", ...(range && { initialRange: { deadline: range } }), ...(who && { initialText: { assignedTo: who } }) });
  const table = <TendersTable props={props} mode={mode} mayWrite={mayWrite} developer={isDeveloper(user)} people={people} />;
  // Find is the source's tenders page: its Upload (tender files, result files) sits over the table, for whoever may change the desk.
  return mode === "find" && mayWrite ? (
    <div className="flex flex-1 flex-col gap-3">
      <UploadMenu />
      {table}
    </div>
  ) : (
    table
  );
}
