import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { AuthShell, FormError } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { appOf, redirectAllowed, sign } from "@/lib/mcp/oauth";
import { toolsFor } from "@/lib/mcp/server";

// Reads searchParams and the session at request time; render on the server instead of prerendering a shell.
export const instant = false;

type Ask = { client_id?: string; redirect_uri?: string; state?: string; code_challenge?: string; code_challenge_method?: string; response_type?: string };

/** The request is one we can answer: a code flow with PKCE, going back to an allowed address. */
function valid(a: Ask): a is Ask & { client_id: string; redirect_uri: string; code_challenge: string } {
  return a.response_type === "code" && !!a.client_id && !!a.code_challenge && a.code_challenge_method === "S256" && redirectAllowed(a.redirect_uri ?? "");
}

async function allow(ask: Ask) {
  "use server";
  // Checked again here: a server action can be called without the page.
  const session = await auth();
  if (!session || session.user.mustSetPassword || !toolsFor(session.user).length || !valid(ask)) redirect("/login");
  const back = new URL(ask.redirect_uri);
  back.searchParams.set("code", sign("code", session.user.id, { cc: ask.code_challenge, ru: ask.redirect_uri, cid: ask.client_id }));
  if (ask.state) back.searchParams.set("state", ask.state);
  redirect(back.toString());
}

export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? sp[k] : undefined);
  const ask: Ask = {
    client_id: one("client_id"),
    redirect_uri: one("redirect_uri"),
    state: one("state"),
    code_challenge: one("code_challenge"),
    code_challenge_method: one("code_challenge_method"),
    response_type: one("response_type"),
  };

  if (!valid(ask)) {
    return (
      <AuthShell title="Cannot connect" subtitle="Dashboard tools for Claude and ChatGPT">
        <FormError>This connection request is not valid. Remove the connector in Claude or ChatGPT and add it again.</FormError>
      </AuthShell>
    );
  }
  const app = appOf(ask.redirect_uri);
  const subtitle = `Dashboard tools for ${app}`;

  const session = await auth();
  if (!session?.user) {
    const here = "/oauth/authorize?" + new URLSearchParams(ask as Record<string, string>).toString();
    redirect("/login?callbackUrl=" + encodeURIComponent(here));
  }
  // A temporary password opens nothing until the person sets their own (auth.ts): no connection either.
  if (session.user.mustSetPassword) redirect("/set-password");
  // The tools follow the person's role and pages (lib/mcp/server.ts ACCESS); with none of them there is nothing to connect.
  const tools = toolsFor(session.user);
  if (!tools.length) {
    return (
      <AuthShell title="Cannot connect" subtitle={subtitle}>
        <FormError>
          Your login has no page that {app} can work with (Club &amp; Run, Cards). Ask a developer to give you the page. You are signed in as {session.user.email}.
        </FormError>
      </AuthShell>
    );
  }

  return (
    <AuthShell title={`Connect ${app}`} subtitle={subtitle}>
      <form action={allow.bind(null, ask)} className="flex flex-col gap-4">
        <p className="text-body text-ink">
          {app} will work as {session.user.email}, with the {tools.length} dashboard tools your role and pages allow. A change of your role or pages changes them at once.
        </p>
        <p className="text-label text-ink-2">After you allow, you go back to {new URL(ask.redirect_uri).host}.</p>
        <Button type="submit" variant="primary" className="h-10 w-full">
          Allow
        </Button>
      </form>
    </AuthShell>
  );
}
