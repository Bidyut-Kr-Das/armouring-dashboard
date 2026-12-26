import { after } from "next/server";
import { db } from "@/lib/db";
import { hasFormula } from "@/lib/tables/limit";
import { prismaDb } from "@/lib/tender/sql";
import { changedOutside } from "@/lib/cached";
import { grantsOf } from "@/lib/access/pages";
import { CLAUDE_WHO, isMcpWrite } from "@/lib/access/usage";
import { logUsage } from "@/lib/access/usage-log";
import { originOf, signedOut, verify } from "@/lib/mcp/oauth";
import { handleRpc } from "@/lib/mcp/server";

// generate_cards syncs every source and plans the cards: as long as the scheduled sync.
export const maxDuration = 300;

/**
 * MCP endpoint for MD sir's rules and the Club & Run and card screens. Claude or ChatGPT connects here; sign-in is the OAuth
 * flow under /oauth. Anyone with a login may connect; each tool is open to the role and pages the app's own screen asks (lib/mcp/server.ts ACCESS).
 */
export async function POST(req: Request) {
  const claims = verify(req.headers.get("authorization")?.replace(/^Bearer /i, ""), "access");
  // Looked up on every call, so a change of role or pages on /dev/access applies at once.
  const row = claims && (await db.user.findUnique({ where: { id: claims.sub }, select: { id: true, role: true, email: true, signedOutAt: true, pages: { select: { page: true, write: true } } } }));
  const user = row && claims && !signedOut(claims, row.signedOutAt) ? row : null;
  if (!user || !claims) {
    return new Response(null, {
      status: 401,
      headers: { "WWW-Authenticate": `Bearer resource_metadata="${originOf(req)}/.well-known/oauth-protected-resource"` },
    });
  }

  let msg: unknown;
  try {
    msg = await req.json();
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  // A person whose rows are limited by a formula gets no tool: they read the data past the tables (lib/tables/limit.ts).
  const caller = (await hasFormula(prismaDb(db), user)) ? null : { role: user.role, pages: grantsOf(user.email, user.pages) };
  const reply = await handleRpc(msg, db, caller, `MCP ${user.email}`);
  // Tools can change lots, orders and rules; calls are few, so any call clears the pages' cached reads.
  changedOutside();
  // meeting_sync carries the MD's meeting records: the log (open to admins and directors) gets the call, not what it carried.
  // A change made through Claude or ChatGPT goes to the usage log as "Claude (draft)" / "ChatGPT (draft)", with the person whose connection it used.
  const call = msg as { method?: unknown; params?: { name?: unknown; arguments?: unknown } } | null;
  const result = (reply as { result?: { isError?: boolean } } | null)?.result;
  const tool = call?.params?.name;
  if (call?.method === "tools/call" && isMcpWrite(tool) && result && !result.isError) {
    after(() => logUsage({ id: user.id, email: user.email, name: claims.app ? `${claims.app} (draft)` : CLAUDE_WHO }, { kind: "edit", screen: "/api/mcp", what: `mcp:${tool}`, field: "arguments", new: tool === "meeting_sync" ? "(the Meeting Board's records: MD only, not logged)" : call.params?.arguments }));
  }
  return reply ? Response.json(reply) : new Response(null, { status: 202 });
}

// No server-to-client stream: the spec lets a server answer GET with 405.
export function GET() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
