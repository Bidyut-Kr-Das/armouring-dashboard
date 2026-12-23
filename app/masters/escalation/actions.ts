"use server";

// Masters > Escalation matrix (user, 23-Dec-26): a root master. Per level of the PO delivery escalation: the name it
// goes by, the days after the PO due date, and the app user it is linked to. Only users are maintained: the mail and
// the WhatsApp number of a level are its user's. The admin and the developers only. Each change is logged in dp_changes.
import { auth } from "@/auth";
import { fullAccess } from "@/lib/access/roles";
import { changed } from "@/lib/cached";
import { dbFor } from "@/lib/db";
import { dpSettings } from "@/lib/drum-purchase/data";
import { DP_SETTINGS, withDefaults } from "@/lib/drum-purchase/settings";

export type MatrixForm = { to1: string; days1: string; user1: string; to2: string; days2: string; user2: string };

export async function saveEscalationMatrix(f: MatrixForm): Promise<string | null> {
  const user = (await auth())?.user;
  if (!user?.email || !fullAccess(user.role)) return "Only the admin and the developers can change this master.";
  const db = dbFor("kgp");
  const ids = [f.user1, f.user2].map((v) => String(v ?? "").trim());
  const known = new Set((await db.user.findMany({ where: { id: { in: ids.filter(Boolean) } }, select: { id: true } })).map((u) => u.id));
  if (ids.some((id) => id && !known.has(id))) return "That user is no longer there. Reload the page.";
  const levels = [
    { to: String(f.to1 ?? "").trim(), afterDays: Number(f.days1), userId: ids[0] || null },
    { to: String(f.to2 ?? "").trim(), afterDays: Number(f.days2), userId: ids[1] || null },
  ];
  if (levels.some((l) => !l.to || !(Number.isFinite(l.afterDays) && l.afterDays >= 0)) || levels[1].afterDays < levels[0].afterDays) return "Give each level a name and its days after the due date (the second level not before the first).";
  const old = await dpSettings();
  const next = withDefaults({ ...old, escalation: [...levels, ...old.escalation.slice(2)] }); // any further level already stored is kept
  await db.setting.upsert({ where: { key: DP_SETTINGS }, create: { key: DP_SETTINGS, value: next, updatedBy: user.email }, update: { value: next, updatedBy: user.email } });
  await db.dpChange.create({ data: { by: user.email, tbl: "settings", key: DP_SETTINGS, field: "escalation", oldValue: JSON.stringify(old.escalation), newValue: JSON.stringify(next.escalation) } });
  changed();
  return null;
}
