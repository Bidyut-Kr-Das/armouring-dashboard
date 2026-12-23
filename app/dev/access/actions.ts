"use server";

import { auth } from "@/auth";
import { isDeveloper, isPageKey, rolePages, type Level } from "@/lib/access/pages";
import { isRole, roleDef } from "@/lib/access/roles";
import { logUsage } from "@/lib/access/usage-log";
import { db } from "@/lib/db";
import { cleanMobile } from "@/lib/freight/rules";
import { sendInvite } from "@/lib/auth/mobile-login";
import { hashPassword, tempPassword } from "@/lib/password";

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

/**
 * A new person, added by a developer on the spot (user, 23-Dec-26): name, email, role and, if given, the mobile number.
 * They start with the role's pages. A temporary password is returned once for the developer to pass on: they sign in
 * with it and must set their own before any page opens (a Google account of that email can use Google instead, which
 * drops the password). Developers only. Logged, without the password.
 */
export async function createUser(input: { name: string; email: string; role: string; mobile: string }): Promise<{ ok: true; temp: string } | { ok: false; error: string }> {
  const me = (await auth())?.user;
  if (!isDeveloper(me)) return { ok: false, error: "Only a developer can add a person." };
  const name = String(input.name ?? "").trim().slice(0, 100);
  const email = String(input.email ?? "").trim().toLowerCase();
  const typed = String(input.mobile ?? "").trim();
  const role = String(input.role ?? "");
  if (!name) return { ok: false, error: "Write the person's name." };
  if (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "Write a valid email." };
  if (!isRole(role)) return { ok: false, error: `Unknown role ${role}.` };
  const mobile = typed ? cleanMobile(typed) : null;
  if (typed && !mobile) return { ok: false, error: "Write the mobile number in 10 digits." };
  if (await db.user.findUnique({ where: { email }, select: { id: true } })) return { ok: false, error: `${email} is already in the list: open that person.` };
  const taken = mobile ? await db.user.findFirst({ where: { mobile }, select: { email: true } }) : null;
  if (taken) return { ok: false, error: `${mobile} is already saved for ${taken.email}.` };
  const temp = tempPassword();
  const pages = Object.entries(rolePages(role)).map(([page, level]) => ({ page, write: level === "write", updatedBy: me!.email ?? "" }));
  try {
    await db.user.create({ data: { name, email, role, mobile, passwordHash: await hashPassword(temp), mustSetPassword: true, pages: { create: pages } } });
  } catch {
    return { ok: false, error: "Could not add: that email or mobile was taken just now. Reload the list." }; // a parallel add or sign-up
  }
  await logUsage(me!, [{ kind: "edit", screen: "/dev/access", what: `user:${email}`, field: "added", old: "", new: `${roleDef(role).label}, ${pages.length} pages${mobile ? `, mobile ${mobile}` : ""}` }]);
  return { ok: true, temp };
}

/** A person's mobile number for mobile sign-in (user, 21-Dec-26); empty removes it. Developers only. Logged. */
export async function saveMobile(input: { id: string; mobile: string }): Promise<SaveResult> {
  const me = (await auth())?.user;
  if (!isDeveloper(me)) return { ok: false, error: "Only a developer can change this." };
  const mobile = input.mobile.trim() ? cleanMobile(input.mobile) : null;
  if (input.mobile.trim() && !mobile) return { ok: false, error: "Write the mobile number in 10 digits." };
  const old = await db.user.findUnique({ where: { id: input.id }, select: { email: true, mobile: true } });
  if (!old) return { ok: false, error: "This person no longer exists. Reload the list." };
  if (old.mobile === mobile) return { ok: true };
  const taken = mobile ? await db.user.findFirst({ where: { mobile, NOT: { id: input.id } }, select: { email: true } }) : null;
  if (taken) return { ok: false, error: `${mobile} is already saved for ${taken.email}.` };
  // A new number needs its own password: the old one is cleared, and the person sets one with a WhatsApp code.
  await db.user.update({ where: { id: input.id }, data: { mobile, mobilePasswordHash: null } });
  await logUsage(me!, [{ kind: "edit", screen: "/dev/access", what: `user:${old.email}`, field: "mobile", old: old.mobile ?? "", new: mobile ?? "" }]);
  return { ok: true };
}

/** Ends every session of this person on every device (user, 21-Dec-26): their next click goes to the sign-in page. */
export async function signOutEverywhere(id: string): Promise<SaveResult> {
  const me = (await auth())?.user;
  if (!isDeveloper(me)) return { ok: false, error: "Only a developer can do this." };
  const u = await db.user.update({ where: { id }, data: { signedOutAt: new Date() }, select: { email: true } }).catch(() => null);
  if (!u) return { ok: false, error: "This person no longer exists. Reload the list." };
  await logUsage(me!, [{ kind: "edit", screen: "/dev/access", what: `user:${u.email}`, field: "sessions", old: "", new: "signed out everywhere" }]);
  return { ok: true };
}

/** Sends this person the WhatsApp invitation to set their mobile password (user, 21-Dec-26). Developers only. Logged. */
export async function sendMobileInvite(id: string): Promise<SaveResult> {
  const me = (await auth())?.user;
  if (!isDeveloper(me)) return { ok: false, error: "Only a developer can do this." };
  try {
    const mobile = await sendInvite(id);
    await logUsage(me!, [{ kind: "edit", screen: "/dev/access", what: `user:${id}`, field: "invite", old: "", new: `WhatsApp to ${mobile}` }]);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not send." };
  }
}

/**
 * Resets a person's password (user, 22-Dec-26). Only for a password sign-in (email or mobile), never a Google one: each
 * password they have becomes a temporary one, returned once for the developer to pass on, and every session ends. They
 * sign in with it and must set their own before any page opens (/set-password). Developers only. Logged, without the password.
 */
// shortcut: the temporary password does not expire, add an expiry if an unused one left standing becomes a worry.
export async function resetPassword(id: string): Promise<{ ok: true; temp: string } | { ok: false; error: string }> {
  const me = (await auth())?.user;
  if (!isDeveloper(me)) return { ok: false, error: "Only a developer can do this." };
  const u = await db.user.findUnique({ where: { id }, select: { email: true, passwordHash: true, mobilePasswordHash: true } });
  if (!u) return { ok: false, error: "This person no longer exists. Reload the list." };
  if (!u.passwordHash && !u.mobilePasswordHash) return { ok: false, error: "This person has no password to reset." };
  const temp = tempPassword();
  const hash = await hashPassword(temp);
  await db.user.update({
    where: { id },
    data: { mustSetPassword: true, signedOutAt: new Date(), ...(u.passwordHash ? { passwordHash: hash } : {}), ...(u.mobilePasswordHash ? { mobilePasswordHash: hash } : {}) },
  });
  await logUsage(me!, [{ kind: "edit", screen: "/dev/access", what: `user:${u.email}`, field: "password", old: "", new: "reset: must set a new one" }]);
  return { ok: true, temp };
}
