import { auth } from "@/auth";
import { boardHtml, mayOpenBoard } from "@/lib/meeting/board";

// The Meeting Board's own page, shown inside /management/meeting. Checked here too: proxy.ts lets in whoever holds
// /management, and the board is the MD's alone (lib/meeting/board.ts).
export async function GET() {
  if (!mayOpenBoard((await auth())?.user)) return new Response("Not authorized.", { status: 403 });
  return new Response(await boardHtml(), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "x-frame-options": "SAMEORIGIN" } });
}
