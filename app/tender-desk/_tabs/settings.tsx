import { Accordion } from "@/components/ui/accordion";
import type { ReactNode } from "react";
import { buttonClass } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { db } from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";
import { istDayOf, SOP_SOURCES } from "@/lib/tables/defs-tx-misc";
import { APS_LIST_SETTING, apsListTo } from "@/lib/tender-desk/aps-list";
import { MERGED_FIELDS } from "@/lib/tenderexec/tender-columns";
import type { StageTabs } from "./index";
import { Notice } from "../../marketing/_parts";
import { addGroupAction, addIndexAction, addMappingAction, addSopAction, saveApsListAction, saveGroup, saveIndex, saveMapping, saveSop } from "../_misc/actions";
import { deskRights, MiscTab } from "../_misc/tab";

// Settings (Tender Executive Dashboard components/v2/{items,sop,activity,admin/*}). Who changes what is as in the source:
// the SOP daily tick by whoever may change the tender desk; SOP responsibilities and the column set-up (mappings, order,
// merged columns) by admins and developers; delete requests by developers only. An add form sits above its table.
// APS list (user, 24-Dec-26): who gets the list of tenders waiting for APS on WhatsApp; chosen by admins and developers.

/** An add form above a table, closed until it is needed. */
const AddForm = ({ action, children, submit }: { action: (f: FormData) => Promise<void>; children: ReactNode; submit: string }) => (
  <Accordion title={submit}>
    <form action={action} className="flex flex-wrap items-end gap-3">
      {children}
      <button type="submit" className={buttonClass("primary")}>{submit}</button>
    </form>
  </Accordion>
);

const SKIP_COLS = new Set(["id", "fileId", "createdAt", "updatedAt", "tenderStatusId", "utilityMappingId"]);
const DB_FIELDS = [...MERGED_FIELDS].sort();

export const SETTINGS_TABS: StageTabs = {
  items: async (sp) => <MiscTab name="tx-items" sp={sp} />,

  sop: async (sp) => {
    const { write, admin } = await deskRights();
    const day = istDayOf({ key: sp.day });
    return (
      <MiscTab
        name="tx-sop"
        sp={sp}
        scopeKey={day}
        edit={write || admin ? { key: "id", save: saveSop.bind(null, day), refresh: ["source", "dailyLogEnabled", "dateEnabled", "isManual"] } : undefined}
        editable={admin ? null : ["dailyLogCheck"]}
        actions={admin ? "sop" : undefined}
      >
        <form className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="tab" value="sop" />
          <Field label="Daily log for (IST date)">
            <Input type="date" name="day" defaultValue={day} className="sm:w-44" />
          </Field>
          <button type="submit" className={buttonClass()}>Show</button>
        </form>
        {admin && (
          <AddForm action={addSopAction} submit="Add responsibility">
            <Field label="Column name"><Input name="columnName" required maxLength={200} className="sm:w-48" /></Field>
            <Field label="Description"><Input name="description" className="sm:w-64" /></Field>
            <Field label="Allocated to"><Input name="allocatedTo" className="sm:w-40" /></Field>
            <Field label="Email"><Input name="email" type="email" className="sm:w-52" /></Field>
            <Field label="Done from where"><Input name="doneFromWhere" className="sm:w-40" /></Field>
            <Field label="Source">
              <Select name="source" defaultValue="MANUAL" className="sm:w-48">
                <option value="">None</option>
                {SOP_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
              </Select>
            </Field>
            <Field label="Date"><Input name="date" type="date" className="sm:w-44" /></Field>
          </AddForm>
        )}
      </MiscTab>
    );
  },

  activity: async (sp) => <MiscTab name="tx-activity" sp={sp} live />,

  mappings: async (sp) => {
    const { admin } = await deskRights();
    return (
      <MiscTab name="tx-mappings" sp={sp} edit={admin ? { key: "id", save: saveMapping, refresh: ["displayName"] } : undefined} actions={admin ? "mappings" : undefined}>
        {admin && (
          <AddForm action={addMappingAction} submit="Add mapping">
            <Field label="Excel header"><Input name="excelHeader" required className="sm:w-64" /></Field>
            <Field label="DB field">
              <Select name="dbField" required defaultValue="" className="sm:w-64">
                <option value="" disabled>Choose a field</option>
                {DB_FIELDS.map((f) => <option key={f} value={f}>{f}</option>)}
              </Select>
            </Field>
            <Field label="Display name (optional)"><Input name="displayName" className="sm:w-56" /></Field>
          </AddForm>
        )}
      </MiscTab>
    );
  },

  indices: async (sp) => {
    const { admin } = await deskRights();
    // The source's /api/column-fields: tender_merged's columns and the merged columns' labels.
    const fields = admin
      ? [...new Set([...Object.keys(Prisma.TenderMergedScalarFieldEnum).filter((c) => !SKIP_COLS.has(c)), ...(await db.columnGroup.findMany({ where: { status: "active" }, select: { label: true } })).map((g) => g.label)])].sort((a, b) => a.localeCompare(b))
      : [];
    return (
      <MiscTab name="tx-indices" sp={sp} edit={admin ? { key: "id", save: saveIndex } : undefined} actions={admin ? "indices" : undefined}>
        {admin && (
          <AddForm action={addIndexAction} submit="Add column index">
            <Field label="Column name">
              <Select name="columnName" required defaultValue="" className="sm:w-64">
                <option value="" disabled>Choose a column</option>
                {fields.map((f) => <option key={f} value={f}>{f}</option>)}
              </Select>
            </Field>
            <Field label="Index"><Input name="displayOrder" required inputMode="numeric" pattern="\d+" className="sm:w-28" /></Field>
            <Field label="Display name (optional)"><Input name="displayName" className="sm:w-56" /></Field>
            <Checkbox name="visible" defaultChecked label="Visible in the tenders table" />
          </AddForm>
        )}
      </MiscTab>
    );
  },

  groups: async (sp) => {
    const { admin } = await deskRights();
    return (
      <MiscTab name="tx-groups" sp={sp} edit={admin ? { key: "id", save: saveGroup } : undefined} actions={admin ? "groups" : undefined}>
        {admin && (
          <AddForm action={addGroupAction} submit="Add merged column">
            <Field label="Label"><Input name="label" required className="sm:w-56" /></Field>
            <Field label="Separator"><Input name="separator" placeholder=" @ " className="sm:w-28" /></Field>
            <Field label="Fields (at least 2, comma separated)"><Input name="fields" required list="tx-group-fields" className="sm:w-96" /></Field>
            <datalist id="tx-group-fields">{DB_FIELDS.map((f) => <option key={f} value={f} />)}</datalist>
          </AddForm>
        )}
      </MiscTab>
    );
  },

  "delete-requests": async (sp) => {
    const { developer } = await deskRights();
    if (!developer) return <p className="text-label text-ink-2">Delete requests are confirmed or rejected by developers.</p>;
    return <MiscTab name="tx-delete-requests" sp={sp} actions="delete-requests" />;
  },

  "aps-list": async (sp) => {
    const { admin } = await deskRights();
    // Only a user with a mobile number can get a WhatsApp message, so only they are offered.
    const [users, saved] = await Promise.all([
      db.user.findMany({ where: { mobile: { not: null } }, select: { id: true, name: true, email: true }, orderBy: [{ name: "asc" }, { email: "asc" }] }),
      db.setting.findUnique({ where: { key: APS_LIST_SETTING } }),
    ]);
    const chosen = new Set(apsListTo(saved?.value));
    return (
      <>
        <Notice error={sp.error} ok={sp.ok} />
        <p className="text-label text-ink-2">
          When the automatic APP sets a tender to Yes, each person ticked here gets one WhatsApp message with the list of every tender whose APP is yes and whose APS is not given yet: tender ID,
          organisation, deadline, item and quantity, as a CSV file kept in Google Drive.
        </p>
        {users.length ? (
          <form action={saveApsListAction} className="space-y-4">
            <fieldset disabled={!admin} className="grid gap-x-6 gap-y-1 md:grid-cols-2 2xl:grid-cols-3">
              <legend className="mb-2 text-label font-medium text-ink">The list goes to</legend>
              {users.map((u) => (
                <Checkbox key={u.id} name="to" value={u.id} defaultChecked={chosen.has(u.id)} label={u.name ? `${u.name} (${u.email})` : u.email} />
              ))}
            </fieldset>
            {admin ? <button type="submit" className={buttonClass("primary")}>Save</button> : <p className="text-caption text-ink-2">Only admins and developers can change this.</p>}
          </form>
        ) : (
          <p className="text-label text-ink">No user has a WhatsApp number yet. Save the number on the user first (Page access), then choose them here.</p>
        )}
        <p className="text-caption text-ink-2">Only users with a WhatsApp number are listed; the number is kept on the user (Page access).</p>
      </>
    );
  },
};
