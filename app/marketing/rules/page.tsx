import { connection } from "next/server";
import { FlowPage } from "@/components/flow/page";
import { buttonClass } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { can, NO_PERMISSION } from "@/lib/access/roles";
import { db } from "@/lib/db";
import { RULE_DEFS } from "@/lib/marketing/rules";
import { readRules } from "@/lib/marketing/write";
import { prismaDb } from "@/lib/tender/sql";
import { requireFlowUser } from "../../flow/_auth";
import { FlowFrame } from "../../flow/_frame";
import { saveRulesAction } from "../actions";
import { Notice, one, type Search } from "../_parts";

export const metadata = { title: "Marketing rules" };
export const instant = false;

/** R5 (Developer Guide §3.16, §6): the module's thresholds, changed by the admin and in force from the next page view. */
export default async function MarketingRulesPage({ searchParams }: { searchParams: Search }) {
  await connection();
  const user = await requireFlowUser("/marketing/rules");
  const sp = await searchParams;
  const rules = await readRules(prismaDb(db));
  const may = can(user, "edit.settings");
  return (
    <FlowFrame>
      <FlowPage title="Marketing rules" subtitle="The limits the Marketing pages work by. A change is in force at once and is logged with who changed it; no deploy is needed.">
        <Notice error={one(sp.error)} ok={one(sp.ok)} />
        <form action={saveRulesAction} className="max-w-2xl space-y-4 rounded-panel border border-line-2 bg-surface p-5">
          {RULE_DEFS.map((r) => (
            <Field key={r.key} label={`${r.label} (default ${r.default})`}>
              <Input name={r.key} type="number" min="0" step="any" defaultValue={rules[r.key]} required disabled={!may} className="w-32" />
            </Field>
          ))}
          {may ? <button type="submit" className={buttonClass("primary")}>Save rules</button> : <p className="text-label text-ink-2">{NO_PERMISSION("edit.settings")}</p>}
        </form>
      </FlowPage>
    </FlowFrame>
  );
}
