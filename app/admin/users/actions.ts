"use server";

import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { can } from "@/lib/access/roles";
import { logUsage } from "@/lib/access/usage-log";
import { db } from "@/lib/db";
import { isRight } from "@/lib/factory/rights";

/** Sets one user's Factory rights: "role" = follow the role's defaults, "custom" = exactly the ticked rights. Admin only. Logged. */
export async function setFactoryRights(form: FormData) {
  const me = (await auth())?.user;
  const back = (err?: string) => redirect(`/admin/users${err ? `?err=${encodeURIComponent(err)}` : ""}`);
  if (!me || !can(me, "edit.users")) return back("Only the admin can change users.");
  const id = String(form.get("id") ?? "");
  const mode = String(form.get("mode") ?? "");
  if (mode !== "role" && mode !== "custom") return back(`Unknown rights mode ${mode}.`);
  const picked = form.getAll("right").map(String);
  const bad = picked.find((r) => !isRight(r));
  if (bad) return back(`Unknown right ${bad}.`);
  const data = mode === "custom" ? { factoryCustom: true, factoryRights: [...new Set(picked)] } : { factoryCustom: false, factoryRights: [] };
  const old = await db.user.findUnique({ where: { id }, select: { email: true, factoryCustom: true, factoryRights: true } });
  const done = await db.user.updateMany({ where: { id }, data });
  const shown = (custom: boolean, rights: string[]) => (custom ? rights.join(", ") || "none" : "same as role");
  if (done.count && old) {
    const [before, after] = [shown(old.factoryCustom, old.factoryRights), shown(data.factoryCustom, data.factoryRights)];
    if (before !== after) await logUsage(me, { kind: "edit", screen: "/admin/users", what: `user:${old.email}`, field: "factoryRights", old: before, new: after });
  }
  back(done.count ? undefined : "No such user.");
}
