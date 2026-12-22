import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { AuthShell, FormError } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { PASSWORD_MIN } from "@/lib/auth/mobile-login";

export const metadata = { title: "Set a new password" };
// Reads the session and searchParams at request time; render on the server instead of prerendering a shell.
export const instant = false;

// Fixed messages by code, so a crafted ?error= link cannot put arbitrary text on the page.
const ERRORS: Record<string, string> = {
  short: `The password must be at least ${PASSWORD_MIN} characters.`,
  same: "Choose a password different from the temporary one.",
};

/**
 * After a developer's reset on /dev/access (user, 22-Dec-26): signed in with the temporary password, the person sets
 * their own here, and no other page opens before (auth.ts authorized). The form is a plain post to save/route.ts.
 */
export default async function SetPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const me = (await auth())?.user;
  if (!me) redirect("/login");
  if (!me.mustSetPassword) redirect("/");

  return (
    <AuthShell title="Set a new password" subtitle="Your password was reset. Choose your own.">
      <div className="flex flex-col gap-4">
        <form action="/set-password/save" method="post" className="flex flex-col gap-4">
          {error && <FormError>{ERRORS[error] ?? "Could not save the password. Try again."}</FormError>}
          {/* for the browser's password manager: which account this new password belongs to */}
          <input type="email" name="email" autoComplete="username" value={me.email ?? ""} readOnly hidden />
          <Field label="New password">
            <Input name="password" type="password" required minLength={PASSWORD_MIN} maxLength={200} autoComplete="new-password" autoFocus />
            <span className="text-caption font-normal text-ink-2">At least {PASSWORD_MIN} characters</span>
          </Field>
          <Button type="submit" variant="primary" className="h-10 w-full">
            Save password
          </Button>
        </form>
        {/* a plain post, as the top bar's Logout (app/logout/route.ts) */}
        <form action="/logout" method="post">
          <Button type="submit" variant="quiet" className="h-10 w-full">
            Sign out
          </Button>
        </form>
      </div>
    </AuthShell>
  );
}
