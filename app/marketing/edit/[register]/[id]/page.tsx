import { connection } from "next/server";
import { notFound } from "next/navigation";
import { FlowPage } from "@/components/flow/page";
import { buttonClass } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { can, NO_PERMISSION } from "@/lib/access/roles";
import { db } from "@/lib/db";
import { readAward } from "@/lib/marketing/awards";
import { readRow } from "@/lib/marketing/read";
import { REGISTERS, type FieldDef } from "@/lib/marketing/registers";
import { prismaDb } from "@/lib/tender/sql";
import { requireFlowUser } from "../../../../flow/_auth";
import { FlowFrame } from "../../../../flow/_frame";
import { saveRecordAction } from "../../../actions";
import { Notice, one, type Search } from "../../../_parts";

export const metadata = { title: "Marketing · Entry" };
export const instant = false;

const area = "min-h-24 w-full rounded-control border border-line bg-surface px-3 py-2 text-body text-ink hover:border-ink-3";

function Control({ f, value }: { f: FieldDef; value: unknown }) {
  const v = value == null ? "" : String(value);
  if (f.type === "bool") return <Checkbox name={f.name} label={f.label} defaultChecked={value === true || value === "true"} />;
  return (
    <Field label={f.required ? `${f.label} *` : f.label}>
      {f.type === "select" ? (
        <Select name={f.name} defaultValue={v} required={f.required}>
          <option value="">–</option>
          {f.options!.map((o) => <option key={o}>{o}</option>)}
        </Select>
      ) : f.type === "long" ? (
        <textarea name={f.name} defaultValue={v} required={f.required} className={area} />
      ) : (
        <Input name={f.name} defaultValue={v} required={f.required} type={f.type === "date" ? "date" : "text"} inputMode={f.type === "number" || f.type === "int" ? "decimal" : undefined} />
      )}
    </Field>
  );
}

/** The one entry form of the Marketing registers (lib/marketing/registers.ts): /marketing/edit/<register>/<id | new>. */
export default async function MarketingEditPage({ params, searchParams }: { params: Promise<{ register: string; id: string }>; searchParams: Search }) {
  await connection();
  const { register, id: raw } = await params;
  const id = decodeURIComponent(raw);
  const reg = REGISTERS[register];
  if (!reg || (id === "new" && reg.noCreate)) notFound();
  const user = await requireFlowUser(`/marketing/edit/${register}/${raw}`);
  const sp = await searchParams;
  const row = id === "new" ? null : reg.key === "award" ? await readAward(prismaDb(db), id) : await readRow(prismaDb(db), reg.table, reg.pk ?? "id", id);
  if (id !== "new" && !row && !reg.upsert) notFound();
  const fields = reg.fields.filter((f) => !f.syncOnly);
  const groups = [...new Set(fields.map((f) => f.group ?? reg.title))];
  const back = reg.key === "tender" && row ? `/marketing/tenders/${id}` : reg.back;
  return (
    <FlowFrame>
      <FlowPage title={id === "new" ? `New: ${reg.title.toLowerCase()}` : reg.title} back={{ href: back, label: "Back" }}>
        <Notice error={one(sp.error)} />
        {!can(user, "edit.tender") ? (
          <p className="text-label text-ink-2">{NO_PERMISSION("edit.tender")}</p>
        ) : (
          <form action={saveRecordAction} className="max-w-5xl space-y-6">
            <input type="hidden" name="register" value={reg.key} />
            <input type="hidden" name="id" value={id === "new" ? "" : id} />
            {groups.map((g) => (
              <fieldset key={g} className="rounded-panel border border-line-2 bg-surface p-5">
                <legend className="px-1 text-label font-semibold text-ink-2">{g}</legend>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {fields.filter((f) => (f.group ?? reg.title) === g).map((f) => (
                    <div key={f.name} className={f.type === "long" ? "sm:col-span-2 lg:col-span-3" : f.type === "bool" ? "self-end" : ""}>
                      <Control f={f} value={row ? row[f.name] : one(sp[f.name])} />
                    </div>
                  ))}
                </div>
              </fieldset>
            ))}
            <button type="submit" className={buttonClass("primary")}>Save</button>
          </form>
        )}
      </FlowPage>
    </FlowFrame>
  );
}
