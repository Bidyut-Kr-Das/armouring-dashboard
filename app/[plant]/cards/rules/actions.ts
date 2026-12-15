"use server";

import { redirect } from "next/navigation";
import { cardEditUser } from "@/lib/cards/edit-guard";
import { changed } from "@/lib/cached";
import { actionDb, actionPlant } from "@/lib/plant-request";
import { changeValue, editRules, RulesError, setMachineOrders, setOrderDecision, setRunOrder } from "@/lib/cards/rules";
import { fullAccess } from "@/lib/access/roles";

const list = (v: FormDataEntryValue | null) => String(v ?? "").split(/[\s,]+/).filter(Boolean);
/** A typed value: JSON when it parses (numbers, true/false, lists), else the text itself. */
const value = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim();
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
};

/** One change to the Card 1 rules, from the rules page. The MD only (admin); stored as a new version with the reason. */
export async function editCard1Rules(form: FormData) {
  const db = await actionDb();
  const user = await cardEditUser("Only the MD can change the Card 1 rules.");
  // Signed out or the view-only "cards" role (the guard's reason), then the MD only (admin).
  if (typeof user === "string" || !fullAccess(user.role)) redirect(`/${await actionPlant()}/cards/rules?err=${encodeURIComponent(typeof user === "string" ? user : "Only the MD can change the Card 1 rules.")}`);
  const f = (k: string) => String(form.get(k) ?? "").trim();
  const edit =
    f("op") === "value" ? changeValue(f("path"), value(form.get("value")))
    : f("op") === "run" ? setRunOrder(f("machine"), list(form.get("orders")))
    : f("op") === "decision" ? setOrderDecision(f("order"), { plan: f("plan") === "yes", reason: f("reason") })
    : setMachineOrders(f("machine"), list(form.get("orders")));
  let msg: string;
  try {
    const v = await editRules(db, edit, user.email ?? "unknown", f("why"));
    msg = `ok=${v.version}`;
  } catch (e) {
    if (!(e instanceof RulesError)) throw e;
    msg = `err=${encodeURIComponent(e.message)}`;
  }
  changed();
  redirect(`/${await actionPlant()}/cards/rules?${msg}`);
}
