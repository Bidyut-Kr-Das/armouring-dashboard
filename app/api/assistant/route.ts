import { z } from "zod";
import { ask, asker, questionsFor } from "@/lib/assistant/ask";
import { VIEW_ONLY, viewOnly } from "@/lib/access/roles";
import { fullAccess } from "@/lib/access/roles";

// The in-app assistant (guided mode): GET = the quick questions of the user's role, POST = one question. Read only.

export async function GET() {
  const user = await asker();
  // ai: the MD may switch AI mode on in the panel (concept §3.2), when its key is set.
  return Response.json(user ? { signedIn: true, questions: questionsFor(user.role), ai: fullAccess(user.role) && !!process.env.CLAUDE_API_KEY } : { signedIn: false, questions: [], ai: false });
}

const Body = z.object({
  text: z.string().max(500).optional(),
  id: z.string().max(40).optional(),
  path: z.string().max(300),
  search: z.string().max(500).default(""),
  source: z.enum(["text", "button", "voice"]),
});

export async function POST(req: Request) {
  const user = await asker();
  if (!user) return Response.json({ reply: "The assistant is not open to you: sign in, or ask a developer if you are signed in." }, { status: 401 });
  if (viewOnly(user)) return Response.json({ reply: VIEW_ONLY }, { status: 403 }); // view-only logins ("cards", "capgoods"): their one desk only (Puja 14-Dec-26)
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success || (!body.data.text?.trim() && !body.data.id)) return Response.json({ reply: "Ask a question." }, { status: 400 });
  try {
    return Response.json(await ask(body.data, user));
  } catch (e) {
    console.error("assistant failed", e);
    return Response.json({ reply: `Could not answer now: ${(e as Error).message}` }, { status: 500 });
  }
}
