import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { googleEnabled, signIn } from "@/auth";
import { AuthShell, FormError } from "@/components/auth-shell";
import { InnerTabs } from "@/components/flow/page";
import { InstallApp } from "@/components/install-app";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { PASSWORD_MIN } from "@/lib/auth/mobile-login";
import { mobileSignIn, sendMobileCode, setMobilePassword } from "./mobile-actions";
import { loginHref, safeReturnPath } from "./paths";

// Reads searchParams at request time; render on the server instead of prerendering a shell.
export const instant = false;

type Search = { error?: string; callbackUrl?: string; by?: string; step?: string; m?: string; note?: string };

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
    <AuthShell title="Welcome back" subtitle="Sign in to Businessflow">
      <div className="flex flex-col gap-4">
        <InnerTabs
          label="Sign in with"
          tabs={[{ id: "email", label: "Email" }, { id: "mobile", label: "Mobile number" }]}
          current={mobile ? "mobile" : "email"}
          href={(t) => loginHref(callbackUrl, t.id === "mobile" ? { by: t.id } : {})}
        />
        {error && <FormError>{ERRORS[error] ?? note ?? "Sign-in failed. Try again."}</FormError>}
        {/* One box for both forms: it stays when they are switched, so the opening motion (auth-shell.css) does not play again. */}
        <div>
        {mobile ? <MobileForms step={step} m={m} note={error ? undefined : note} callbackUrl={callbackUrl} /> : (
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
            <Input name="email" type="email" required autoComplete="email" placeholder="you@company.com" />
          </Field>
          <Field label="Password">
            <Input name="password" type="password" required autoComplete="current-password" />
          </Field>
          <Button type="submit" variant="primary" className="h-10 w-full">
            Sign in
          </Button>
        </form>
        )}
        </div>
        {googleEnabled && !step && (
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
        <InstallApp className={buttonClass("secondary", "w-full")} />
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
function MobileForms({ step, m, note, callbackUrl }: { step?: string; m?: string; note?: string; callbackUrl?: string }) {
  const number = (m ?? "").replace(/\D/g, "").slice(-10);
  const back = (q: Record<string, string>) => loginHref(callbackUrl, { by: "mobile", ...q });
  const keep = callbackUrl ? <input type="hidden" name="callbackUrl" value={callbackUrl} /> : null;
  if (step === "code")
    return (
      <form className="flex flex-col gap-4" action={sendMobileCode}>
        {keep}
        <p className="text-label text-ink-2">First time, or forgot your password? Get a code on WhatsApp and set a new password.</p>
        <Field label="Mobile number"><Input name="mobile" type="tel" inputMode="numeric" required autoComplete="tel" defaultValue={number} placeholder="10-digit mobile" /></Field>
        <Button type="submit" variant="primary" className="h-10 w-full">Send code on WhatsApp</Button>
        <Link href={back({})} className="text-center text-label font-medium text-primary">Back to sign in</Link>
      </form>
    );
  if (step === "set")
    return (
      <form className="flex flex-col gap-4" action={setMobilePassword}>
        {keep}
        {note && <p role="status" className="rounded-control bg-accent-soft px-3 py-2 text-label text-accent-ink">{note}</p>}
        <Field label="Mobile number"><Input name="mobile" type="tel" inputMode="numeric" required autoComplete="tel" defaultValue={number} /></Field>
        <Field label="Code from WhatsApp"><Input name="code" inputMode="numeric" required autoComplete="one-time-code" maxLength={6} /></Field>
        <Field label={`New password (at least ${PASSWORD_MIN} characters)`}><Input name="password" type="password" required minLength={PASSWORD_MIN} autoComplete="new-password" /></Field>
        <Button type="submit" variant="primary" className="h-10 w-full">Set password and sign in</Button>
        <Link href={back({ step: "code", m: number })} className="text-center text-label font-medium text-primary">Send the code again</Link>
      </form>
    );
  return (
    <form className="flex flex-col gap-4" action={mobileSignIn}>
      {keep}
      <Field label="Mobile number"><Input name="mobile" type="tel" inputMode="numeric" required autoComplete="tel" defaultValue={number} placeholder="10-digit mobile" /></Field>
      {/* The link is on the label's row: this form is then as tall as the email one, and nothing moves between the two. */}
      <div className="relative">
        <Field label="Password"><Input name="password" type="password" required autoComplete="current-password" /></Field>
        <Link href={back({ step: "code", m: number })} className="absolute top-0 right-0 text-label font-medium text-primary">First time, or forgot it?</Link>
      </div>
      <Button type="submit" variant="primary" className="h-10 w-full">Sign in</Button>
    </form>
  );
}
