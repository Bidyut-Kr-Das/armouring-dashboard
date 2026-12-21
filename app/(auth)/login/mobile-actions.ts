"use server";
// Mobile number sign-in forms (user, 21-Dec-26). Kept at module level: an inline action that calls a helper made inside the
// page cannot be sent to the browser, and the page failed with a server error (21-Dec-26).
import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { signIn } from "@/auth";
import { CODE_MIN, sendLoginCode } from "@/lib/auth/mobile-login";
import { loginHref, safeReturnPath } from "./paths";

const text = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const back = (fd: FormData, q: Record<string, string>) => loginHref(text(fd, "callbackUrl") || undefined, { by: "mobile", ...q });

async function signInWith(fd: FormData, fields: Record<string, string>, failed: string, q: Record<string, string>) {
  try {
    await signIn("mobile", { ...fields, redirectTo: safeReturnPath(text(fd, "callbackUrl")) });
  } catch (e) {
    if (e instanceof AuthError) redirect(back(fd, { ...q, error: failed }));
    throw e;
  }
}

/** Number and password. */
export async function mobileSignIn(fd: FormData) {
  const mobile = text(fd, "mobile");
  await signInWith(fd, { mobile, password: text(fd, "password") }, "MobileSignin", { m: mobile });
}

/** First time or forgot: a code on WhatsApp, then the set-password form. */
export async function sendMobileCode(fd: FormData) {
  const mobile = text(fd, "mobile");
  let note = `If ${mobile} is saved for your account, a code is on its way on WhatsApp. It works for ${CODE_MIN} minutes.`;
  try {
    await sendLoginCode(mobile);
  } catch (e) {
    note = e instanceof Error ? e.message : "Could not send the code.";
    redirect(back(fd, { step: "code", m: mobile, error: "Code", note }));
  }
  redirect(back(fd, { step: "set", m: mobile, note }));
}

/** Number, WhatsApp code and new password: sets it and signs in. */
export async function setMobilePassword(fd: FormData) {
  const mobile = text(fd, "mobile");
  await signInWith(fd, { mobile, code: text(fd, "code"), password: text(fd, "password") }, "CodeSignin", { step: "set", m: mobile });
}
