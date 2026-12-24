import { upgradeWebSocket } from "@vercel/functions";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { auth } from "@/auth";
import { canRead } from "@/lib/access/pages";
import { liveOn, subscribe } from "@/lib/freight/live";
import { TP_COOKIE, transporterByToken } from "@/lib/freight/transporters";

// The freight auction's live channel (lib/freight/live.ts): readers of /logistics and signed-in transporters. It sends
// only "ready" and "changed", never data; the page reads its data again through its own API. A socket closes when the
// function reaches its time limit, and the page connects again.
export const maxDuration = 800; // Vercel Pro's longest

export async function GET() {
  await connection();
  if (!liveOn()) return new Response("Live update is off here.", { status: 501 });
  const tp = await transporterByToken((await cookies()).get(TP_COOKIE)?.value);
  if (!tp && !canRead((await auth())?.user, "/logistics")) return new Response("Sign in first.", { status: 401 });
  try {
    return await upgradeWebSocket((socket) => {
      const send = (m: string) => { if (socket.readyState === socket.OPEN) socket.send(m); };
      const off = subscribe(() => send("changed"));
      const beat = setInterval(() => { if (socket.readyState === socket.OPEN) socket.ping(); }, 25_000);
      const end = () => { off(); clearInterval(beat); };
      socket.on("close", end);
      socket.on("error", end);
      send("ready");
    }, { maxPayload: 1024 });
  } catch (e) {
    console.error("[freight live]", e instanceof Error ? e.message : e); // not a Vercel runtime (next dev): the page polls
    return new Response("Live update is not available.", { status: 501 });
  }
}
