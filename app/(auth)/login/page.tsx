import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { googleEnabled, signIn } from "@/auth";
import { AuthShell, FormError } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { CODE_MIN, PASSWORD_MIN, sendLoginCode } from "@/lib/auth/mobile-login";

// Reads searchParams at request time; render on the server instead of prerendering a shell.
export const instant = false;

/**
 * Where to go after sign-in. Auth.js sends a full URL (http://host/admin); we keep only its path,
 * so a crafted link can never send people to another site.
 */
function safeReturnPath(callbackUrl?: string) {
  if (!callbackUrl) return "/";
  try {
    const u = new URL(callbackUrl, "http://local");
    return u.pathname.startsWith("/") && !u.pathname.startsWith("//") ? u.pathname + u.search : "/";
  } catch {
    return "/";
  }
}

type Search = { error?: string; callbackUrl?: string; by?: string; step?: string; m?: string; note?: string };

/** The same page with other choices, keeping where to go after sign-in. */
function loginHref(callbackUrl: string | undefined, q: Record<string, string>) {
  const sp = new URLSearchParams(q);
  if (callbackUrl) sp.set("callbackUrl", callbackUrl);
  return `/login?${sp}`;
}

const ERRORS: Record<string, string> = {
  CredentialsSignin: "Wrong email or password.",
  MobileSignin: "Wrong mobile number or password. First time here, or forgot it? Get a code on WhatsApp.",
  CodeSignin: "The code is wrong or too old, or the password is shorter than 8 characters.",
  AccessDenied: "Sign in with your company Google account.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { error, callbackUrl, by, step, m, note } = await searchParams;
  const redirectTo = safeReturnPath(callbackUrl);
  const mobile = by === "mobile";

  return (
    <AuthShell title="Sign in" subtitle="Businessflow Dashboard">
      <div className="flex flex-col gap-4">
        <nav aria-label="Sign in with" className="flex gap-1.5">
          {[{ v: "", label: "Email" }, { v: "mobile", label: "Mobile number" }].map((o) => {
            const on = (by ?? "") === o.v || (o.v === "mobile" && mobile);
            return (
              <Link key={o.label} href={loginHref(callbackUrl, o.v ? { by: o.v } : {})} aria-current={on ? "true" : undefined}
                className={`inline-flex h-8 flex-1 items-center justify-center rounded-full border text-label ${on ? "border-accent bg-accent-soft font-semibold text-accent-ink" : "border-line bg-surface text-ink-2 hover:border-accent hover:text-accent-ink"}`}>
                {o.label}
              </Link>
            );
          })}
        </nav>
        {error && <FormError>{ERRORS[error] ?? note ?? "Sign-in failed. Try again."}</FormError>}
        {mobile ? <MobileForms step={step} m={m} note={error ? undefined : note} callbackUrl={callbackUrl} redirectTo={redirectTo} /> : (
        <>
        <form
          className="flex flex-col gap-4"
          action={async (formData) => {
            "use server";
            try {
              await signIn("credentials", {
                email: formData.get("email"),
                password: formData.get("password"),
                redirectTo,
              });
            } catch (e) {
              // Success throws Next's redirect; only auth failures are handled here.
              if (e instanceof AuthError) redirect(`/login?error=${e.type}`);
              throw e;
            }
          }}
        >
          <Field label="Email">
            <Input name="email" type="email" required autoComplete="email" />
          </Field>
          <Field label="Password">
            <Input name="password" type="password" required autoComplete="current-password" />
          </Field>
          <Button type="submit" variant="primary" className="h-10 w-full">
            Sign in
          </Button>
        </form>
        {googleEnabled && (
          <>
            <div className="flex items-center gap-3 text-label text-ink-2" aria-hidden>
              <span className="h-px flex-1 bg-line" />
              or
              <span className="h-px flex-1 bg-line" />
            </div>
            <form
              action={async () => {
                "use server";
                await signIn("google", { redirectTo });
              }}
            >
              <Button type="submit" className="h-10 w-full">
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
                  <path fill="#4285F4" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8Z" />
                  <path
                    fill="#34A853"
                    d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.8c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23Z"
                  />
                  <path fill="#FBBC05" d="M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7.1H2.1a11 11 0 0 0 0 9.8l3.7-2.8Z" />
                  <path fill="#EA4335" d="M12 5.4c1.6 0 3 .6 4.2 1.6l3.1-3.1A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4Z" />
                </svg>
                Continue with Google
              </Button>
            </form>
          </>
        )}
        </>
        )}
        <p className="text-center text-label text-ink-2">
          New here?{" "}
          <Link href="/signup" className="font-medium text-primary">
            Create an account
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}

/**
 * Mobile number sign-in (user, 21-Dec-26): number and password; or, the first time and after forgetting it, a WhatsApp code
 * and a new password. The number must be saved for the person on /dev/access.
 */
function MobileForms({ step, m, note, callbackUrl, redirectTo }: { step?: string; m?: string; note?: string; callbackUrl?: string; redirectTo: string }) {
  const number = (m ?? "").replace(/\D/g, "").slice(-10);
  const back = (q: Record<string, string>) => loginHref(callbackUrl, { by: "mobile", ...q });
  const signInWith = async (fields: Record<string, FormDataEntryValue | null>, failed: string, q: Record<string, string>) => {
    try {
      await signIn("mobile", { ...fields, redirectTo });
    } catch (e) {
      if (e instanceof AuthError) redirect(back({ ...q, error: failed }));
      throw e;
    }
  };
  if (step === "code")
    return (
      <form className="flex flex-col gap-4" action={async (fd) => {
        "use server";
        const mobile = String(fd.get("mobile") ?? "");
        let note = `If ${mobile} is saved for your account, a code is on its way on WhatsApp. It works for ${CODE_MIN} minutes.`;
        try { await sendLoginCode(mobile); } catch (e) { note = e instanceof Error ? e.message : "Could not send the code."; redirect(back({ step: "code", m: mobile, error: "Code", note })); }
        redirect(back({ step: "set", m: mobile, note }));
      }}>
        <p className="text-label text-ink-2">First time, or forgot your password? Get a code on WhatsApp and set a new password.</p>
        <Field label="Mobile number"><Input name="mobile" type="tel" inputMode="numeric" required autoComplete="tel" defaultValue={number} placeholder="10-digit mobile" /></Field>
        <Button type="submit" variant="primary" className="h-10 w-full">Send code on WhatsApp</Button>
        <Link href={back({})} className="text-center text-label font-medium text-primary">Back to sign in</Link>
      </form>
    );
  if (step === "set")
    return (
      <form className="flex flex-col gap-4" action={async (fd) => {
        "use server";
        await signInWith({ mobile: fd.get("mobile"), code: fd.get("code"), password: fd.get("password") }, "CodeSignin", { step: "set", m: String(fd.get("mobile") ?? "") });
      }}>
        {note && <p role="status" className="rounded-control bg-accent-soft px-3 py-2 text-label text-accent-ink">{note}</p>}
        <Field label="Mobile number"><Input name="mobile" type="tel" inputMode="numeric" required autoComplete="tel" defaultValue={number} /></Field>
        <Field label="Code from WhatsApp"><Input name="code" inputMode="numeric" required autoComplete="one-time-code" maxLength={6} /></Field>
        <Field label={`New password (at least ${PASSWORD_MIN} characters)`}><Input name="password" type="password" required minLength={PASSWORD_MIN} autoComplete="new-password" /></Field>
        <Button type="submit" variant="primary" className="h-10 w-full">Set password and sign in</Button>
        <Link href={back({ step: "code", m: number })} className="text-center text-label font-medium text-primary">Send the code again</Link>
      </form>
    );
  return (
    <form className="flex flex-col gap-4" action={async (fd) => {
      "use server";
      await signInWith({ mobile: fd.get("mobile"), password: fd.get("password") }, "MobileSignin", { m: String(fd.get("mobile") ?? "") });
    }}>
      <Field label="Mobile number"><Input name="mobile" type="tel" inputMode="numeric" required autoComplete="tel" defaultValue={number} placeholder="10-digit mobile" /></Field>
      <Field label="Password"><Input name="password" type="password" required autoComplete="current-password" /></Field>
      <Button type="submit" variant="primary" className="h-10 w-full">Sign in</Button>
      <Link href={back({ step: "code", m: number })} className="text-center text-label font-medium text-primary">First time, or forgot your password?</Link>
    </form>
  );
}
