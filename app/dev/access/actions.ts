"use server";

import { auth } from "@/auth";
import { isDeveloper, isPageKey, type Level } from "@/lib/access/pages";
import { isRole, roleDef } from "@/lib/access/roles";
import { logUsage } from "@/lib/access/usage-log";
import { db } from "@/lib/db";

export type SaveResult = { ok: true } | { ok: false; error: string };

/**
 * One person's role and pages, as the developer set them on /dev/access. Developers only; any role may be given, but
 * the last developer cannot be made something else (nobody could open this page again). Pages are replaced as a set. Logged.
 */
export async function saveAccess(input: { id: string; role: string; pages: Record<string, Level> }): Promise<SaveResult> {
  const me = (await auth())?.user;
  if (!isDeveloper(me)) return { ok: false, error: "Only a developer can change page access." };
  const { id, role } = input;
  const pages = Object.fromEntries(Object.entries(input.pages).filter(([k]) => isPageKey(k))); // a page that is gone (/gtp): its old grant is dropped
  if (!isRole(role)) return { ok: false, error: `Unknown role ${role}.` };
  const bad = Object.entries(pages).find(([, v]) => v !== "read" && v !== "write");
  if (bad) return { ok: false, error: `Unknown level for ${bad[0]}.` };

  const old = await db.user.findUnique({ where: { id }, select: { email: true, role: true, pages: { select: { page: true, write: true } } } });
  if (!old) return { ok: false, error: "This person no longer exists. Reload the list." };
  if (old.role === "developer" && role !== "developer" && (await db.user.count({ where: { role: "developer" } })) <= 1)
    return { ok: false, error: "Keep at least one developer: nobody else can open this page." };

  const rows = Object.entries(pages).map(([page, level]) => ({ userId: id, page, write: level === "write", updatedBy: me!.email ?? "" }));
  await db.$transaction([
    db.user.update({ where: { id }, data: { role } }),
    db.pageAccess.deleteMany({ where: { userId: id } }),
    db.pageAccess.createMany({ data: rows }),
  ]);

  const shown = (ps: { page: string; write: boolean }[]) => ps.map((p) => `${p.page}${p.write ? " (write)" : ""}`).sort().join(", ") || "none";
  const [before, after] = [shown(old.pages), shown(rows)];
  const what = `user:${old.email}`;
  await logUsage(me!, [
    ...(old.role !== role ? [{ kind: "edit" as const, screen: "/dev/access", what, field: "role", old: roleDef(old.role).label, new: roleDef(role).label }] : []),
    ...(before !== after ? [{ kind: "edit" as const, screen: "/dev/access", what, field: "pages", old: before, new: after }] : []),
  ]);
  return { ok: true };
}
