// Meeting Board: the MD's one-time Google consent for his calendar (lib/meeting/calendar.ts).
//   npm run meeting:token      on a computer where the MD can sign in to Google; needs GOOGLE_CREDENTIALS_JSON in .env
// Opens no browser itself: it prints a link. The MD opens it, signs in as himself and allows "See and edit events".
// It then prints MEETING_GOOGLE_TOKEN_JSON to set on the server. The token is a secret: never commit it.
try {
  process.loadEnvFile(".env");
} catch {
  /* no .env here: the setting comes from the shell */
}
import { createServer } from "node:http";
import { google } from "googleapis";
import { CALENDAR_SCOPE } from "../lib/meeting/calendar.ts";
import { MD_EMAIL } from "../lib/khg/md.ts";

const app = JSON.parse(process.env.GOOGLE_CREDENTIALS_JSON ?? "{}") as { installed?: { client_id: string; client_secret: string }; web?: { client_id: string; client_secret: string } };
const id = app.installed ?? app.web;
if (!id) throw new Error("GOOGLE_CREDENTIALS_JSON is not set, or has no installed or web client.");
const PORT = 53682;
const auth = new google.auth.OAuth2(id.client_id, id.client_secret, `http://127.0.0.1:${PORT}`);

createServer(async (req, res) => {
  const code = new URL(req.url ?? "/", "http://127.0.0.1").searchParams.get("code");
  if (!code) return void res.end("No code in this request.");
  try {
    const { tokens } = await auth.getToken(code);
    if (!tokens.refresh_token) throw new Error("Google gave no refresh token. Remove the app under myaccount.google.com/permissions and run this again.");
    res.end("Done. You can close this tab.");
    console.log("\nSet this on the server (one line):\nMEETING_GOOGLE_TOKEN_JSON=" + JSON.stringify({ refresh_token: tokens.refresh_token }));
  } catch (e) {
    res.end("Not done: see the terminal.");
    console.error(e instanceof Error ? e.message : e);
  }
  process.exit(0);
}).listen(PORT, "127.0.0.1", () => {
  console.log(`Open this link and sign in as ${MD_EMAIL}:\n\n` + auth.generateAuthUrl({ access_type: "offline", prompt: "consent", scope: [CALENDAR_SCOPE], login_hint: MD_EMAIL }));
});
