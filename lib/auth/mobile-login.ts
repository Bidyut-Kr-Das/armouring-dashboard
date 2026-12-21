// Mobile number sign-in (user, 21-Dec-26). A person whose mobile is saved on /dev/access signs in with it and their password.
// The first time, or after forgetting it, a 6-digit code comes on WhatsApp (the reminder engine, lib/tender/notify.ts) and
// they set the password with it. The email and Google sign-ins are unchanged.
import { createHash, randomInt, randomUUID } from "node:crypto";
import { db } from "../db.ts";
import { cleanMobile } from "../freight/rules.ts";
import { hashPassword, verifyPassword } from "../password.ts";
import { withNotifier } from "../tender/notify.ts";

export const CODE_MIN = 5;
const CODE_TRIES = 5, CODES_PER_15_MIN = 3;
export const PASSWORD_MIN = 8;
const sha = (t: string) => createHash("sha256").update(t).digest("hex");
const signer = (mobile: string) => db.user.findUnique({ where: { mobile }, select: { id: true, email: true, name: true, role: true, mobilePasswordHash: true } });

export { cleanMobile };

/**
 * Sends a code on WhatsApp. Says nothing about whether the number is known: the page shows the same answer for every number.
 * Throws only when WhatsApp cannot be reached for a known number, so the person knows to ask an admin.
 */
export async function sendLoginCode(raw: string) {
  const mobile = cleanMobile(raw);
  if (!mobile) throw new Error("Write your 10-digit mobile number.");
  const u = await signer(mobile);
  if (!u) return;
  if ((await db.userLoginCode.count({ where: { userId: u.id, createdAt: { gt: new Date(Date.now() - 15 * 60_000) } } })) >= CODES_PER_15_MIN) return;
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.$transaction([
    db.userLoginCode.updateMany({ where: { userId: u.id, usedAt: null }, data: { usedAt: new Date() } }),
    db.userLoginCode.create({ data: { userId: u.id, codeHash: sha(`${u.id}:${code}`), expiresAt: new Date(Date.now() + CODE_MIN * 60_000) } }),
  ]);
  const text = `Businessflow Dashboard: your code to set your password is *${code}*\nValid for ${CODE_MIN} minutes. Do not share it.`;
  const sent = await withNotifier(
    (publish) => publish({ id: randomUUID(), version: 1, notification_platform: "whatsapp", type: "whatsapp_text", sender: "reminder_engine", recipient: { to: `91${mobile}` }, text }),
    { log: false },
  ).catch((e) => { console.error("[mobile login]", e instanceof Error ? e.message : e); return false; });
  if (!sent) throw new Error("WhatsApp could not be reached. Try again in a few minutes, or ask the admin.");
}

export type Signed = { id: string; email: string; name: string | null; role: string };
const signed = ({ id, email, name, role }: Signed): Signed => ({ id, email, name, role });

/** Number and password. Null for an unknown number, no password yet, or a wrong password (the same answer for all). */
export async function mobilePasswordLogin(raw: string, password: string): Promise<Signed | null> {
  const mobile = cleanMobile(raw);
  const u = mobile ? await signer(mobile) : null;
  if (!u?.mobilePasswordHash || !(await verifyPassword(password, u.mobilePasswordHash))) return null;
  return signed(u);
}

/** Number, WhatsApp code and the new password: sets it and signs in. Null when the code is wrong, used or too old. */
export async function setPasswordWithCode(raw: string, code: string, password: string): Promise<Signed | null> {
  const mobile = cleanMobile(raw);
  const u = mobile ? await signer(mobile) : null;
  if (!u || password.length < PASSWORD_MIN) return null;
  const row = await db.userLoginCode.findFirst({ where: { userId: u.id, usedAt: null, expiresAt: { gt: new Date() } }, orderBy: { id: "desc" } });
  if (!row) return null;
  // Count the try first, in one step, so many tries sent together cannot pass the limit.
  const tried = await db.userLoginCode.updateMany({ where: { id: row.id, usedAt: null, attempts: { lt: CODE_TRIES } }, data: { attempts: { increment: 1 } } });
  if (!tried.count || row.codeHash !== sha(`${u.id}:${code.trim()}`)) return null;
  const used = await db.userLoginCode.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  if (!used.count) return null;
  await db.user.update({ where: { id: u.id }, data: { mobilePasswordHash: await hashPassword(password) } });
  return signed(u);
}

/** The site's address for links in messages. */
const siteUrl = () => (process.env.FREIGHT_APP_URL || "https://armouring-dashboard-v1.vercel.app").replace(/\/$/, "");

/** A WhatsApp to a person whose mobile is saved: the site is ready, set your password once with a code (user, 21-Dec-26). */
export async function sendInvite(userId: string) {
  const u = await db.user.findUnique({ where: { id: userId }, select: { name: true, mobile: true } });
  if (!u?.mobile) throw new Error("Save the mobile number first.");
  const link = `${siteUrl()}/login?by=mobile&step=code&m=${u.mobile}`;
  const text = [
    "*Laser Group - Businessflow Dashboard*",
    `Hello ${u.name ?? ""}, the Freight auction site is live.`.replace(" ,", ","),
    `Create your login once: open ${link} , tap *Send code on WhatsApp*, and set your own password with the code.`,
    "After that, sign in with your mobile number and that password.",
  ].join("\n");
  const sent = await withNotifier((publish) => publish({ id: randomUUID(), version: 1, notification_platform: "whatsapp", type: "whatsapp_text", sender: "reminder_engine", recipient: { to: `91${u.mobile}` }, text }));
  if (!sent) throw new Error("WhatsApp did not take the message. Try again.");
  return u.mobile;
}
