import { auth } from "@/auth";
import { PASSWORD_MIN } from "@/lib/auth/mobile-login";
import { db } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";

/**
 * Saves a person's own password after a developer's reset on /dev/access (user, 22-Dec-26). A plain form post, not a
 * server action (as app/logout/route.ts): right after sign-in the address is still the page they asked for while the
 * set-password page shows, and a server action posts to that address, which proxy.ts turns away. Every password sign-in
 * they have (email, mobile) takes the new password, as the reset gave each the temporary one.
 */
export async function POST(req: Request) {
  const to = (path: string) => Response.redirect(new URL(path, req.url), 303);
  // Only our own form may post here: the server action this stands in for checked that itself.
  if ((req.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin") return new Response("Forbidden", { status: 403 });
  const me = (await auth())?.user;
  if (!me?.mustSetPassword) return to("/");
  const password = String((await req.formData().catch(() => null))?.get("password") ?? "");
  if (password.length < PASSWORD_MIN || password.length > 200) return to("/set-password?error=short");
  const u = await db.user.findUnique({ where: { id: me.id }, select: { passwordHash: true, mobilePasswordHash: true } });
  for (const old of [u?.passwordHash, u?.mobilePasswordHash]) if (old && (await verifyPassword(password, old))) return to("/set-password?error=same");
  const hash = await hashPassword(password);
  await db.user.update({
    where: { id: me.id },
    data: { mustSetPassword: false, ...(u?.passwordHash ? { passwordHash: hash } : {}), ...(u?.mobilePasswordHash ? { mobilePasswordHash: hash } : {}) },
  });
  return to("/");
}
