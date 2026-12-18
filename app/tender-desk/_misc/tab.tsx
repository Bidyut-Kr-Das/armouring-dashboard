import type { ReactNode } from "react";
import { auth } from "@/auth";
import { tableProps } from "@/components/table/server-table";
import type { EditSpec } from "@/components/table/server-data-table";
import { canWrite } from "@/lib/access/pages";
import { ADMIN_ROLES, TENDER_DESK } from "@/lib/tenderexec/dal";
import { TX_MISC_TABLES } from "@/lib/tables/defs-tx-misc";
import { Notice } from "../../marketing/_parts";
import type { Search } from "../_tabs";
import { ActionsTable } from "./rows";

/** What the signed-in reader may do on the tender desk: change tenders (write grant), admin set-up, developer tools. */
export async function deskRights() {
  const user = (await auth())?.user;
  const role = user?.role ?? "";
  return { user, write: canWrite(user, TENDER_DESK), admin: (ADMIN_ROLES as readonly string[]).includes(role), developer: role === "developer" };
}

/**
 * One tab of lib/tables/defs-tx-misc.ts: the last action's note, an optional form above, then the shared table.
 * `edit` is given only to those who may change it, and then only `editable` columns keep their pencil (null = all).
 * `live`: read the first page uncached (tables other apps and agents keep writing to: activity, the AI pipeline).
 */
export async function MiscTab({
  name,
  sp,
  edit,
  editable = null,
  actions,
  scopeKey,
  live,
  children,
}: {
  name: keyof typeof TX_MISC_TABLES;
  sp: Search;
  edit?: EditSpec;
  editable?: readonly string[] | null;
  actions?: "sop" | "mappings" | "indices" | "groups" | "delete-requests";
  scopeKey?: string;
  live?: boolean;
  children?: ReactNode;
}) {
  const where = { machineCode: "FLOW", plant: "kgp", scopeKey };
  const props = await tableProps(live ? { def: TX_MISC_TABLES[name], ...where } : { name, ...where });
  if (edit && editable) props.columns = props.columns.map((c) => (editable.includes(c.key) ? c : { ...c, edit: undefined, editText: undefined }));
  return (
    <>
      <Notice error={sp.error} ok={sp.ok} />
      {children}
      <ActionsTable props={props} edit={edit} actions={actions} />
    </>
  );
}
