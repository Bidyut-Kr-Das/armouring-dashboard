import { auth } from "@/auth";
import { canRead } from "@/lib/access/pages";
import { DESK_HTML } from "@/lib/legal/desk-html";
import { DESK_SHIM } from "@/lib/legal/desk-shim";
import { LEGAL } from "@/lib/legal/rules";

// The MD's Legal app page itself (lib/legal/desk-html.ts), on this app's records: shown inside /legal/desk-view.
export async function GET() {
  if (!canRead((await auth())?.user, LEGAL)) return new Response("You may not open Legal.", { status: 403 });
  return new Response(DESK_HTML.replace("<!--SHIM-->", DESK_SHIM), {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "SAMEORIGIN" },
  });
}
