import { Accordion } from "@/components/ui/accordion";
import type { ReactNode } from "react";
import { buttonClass } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { db } from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";
import { istDayOf, SOP_SOURCES } from "@/lib/tables/defs-tx-misc";
import { MERGED_FIELDS } from "@/lib/tenderexec/tender-columns";
import type { StageTabs } from "./index";
import { addGroupAction, addIndexAction, addMappingAction, addSopAction, saveGroup, saveIndex, saveMapping, saveSop } from "../_misc/actions";
import { deskRights, MiscTab } from "../_misc/tab";

// Settings (Tender Executive Dashboard components/v2/{items,sop,activity,admin/*}). Who changes what is as in the source:
// the SOP daily tick by whoever may change the tender desk; SOP responsibilities and the column set-up (mappings, order,
// merged columns) by admins and developers; delete requests by developers only. An add form sits above its table.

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
};
