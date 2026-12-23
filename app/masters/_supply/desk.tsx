import { tableProps, type TableOptions } from "@/components/table/server-table";
import { canWrite } from "@/lib/access/pages";
import { CLEAR_EDIT } from "@/lib/tables/defs-tender";
import { ADMIN_ROLES, TENDER_DESK } from "@/lib/tenderexec/dal";
import { getSupplyPartyNames, getUtilityPartyNames } from "@/lib/tenderexec/actions/performanceCertificates";
import { PerformanceTable, SupplyTable } from "./tables";

type User = Parameters<typeof canWrite>[0] & { role?: string | null };

/** The tender executive dashboard's edits on Sales > Supply history and Masters > Performance history (app/enquiry/_desk.tsx renders this). */
export async function SupplyDeskTable({ table, options, user }: { table: "tq-supply-history" | "tq-performance"; options: TableOptions; user: User }) {
  const mayWrite = canWrite(user, TENDER_DESK) || canWrite(user, table === "tq-supply-history" ? "/sales" : "/masters");
  const props = await tableProps(options);
  if (table === "tq-supply-history") return <SupplyTable props={props} mayWrite={mayWrite} />;
  if (!mayWrite) return <PerformanceTable props={props} mayWrite={false} options={{}} />;
  const [parties, utilities] = await Promise.all([getSupplyPartyNames(), getUtilityPartyNames()]);
  const admin = (ADMIN_ROLES as readonly string[]).includes(user.role ?? "");
  return (
    <PerformanceTable
      props={props}
      mayWrite
      options={{
        party: [...parties, CLEAR_EDIT],
        utilityNames: [...utilities, CLEAR_EDIT],
        utilityOrClient: ["CLIENT", "UTILITY", CLEAR_EDIT],
        // Use / not use: admins only, as in the source.
        ...(admin && { useNotUse: ["USE", "NOT_USE", CLEAR_EDIT] }),
      }}
    />
  );
}
