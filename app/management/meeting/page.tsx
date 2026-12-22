import { redirect } from "next/navigation";
import { connection } from "next/server";
import { mayOpenBoard } from "@/lib/meeting/board";
import { requireFlowUser } from "../../flow/_auth";
import { FlowFrame } from "../../flow/_frame";

export const metadata = { title: "Meeting board" };
export const instant = false;

// Management > Meeting (MD's mail 22-Dec-26): his Meeting Board from the Claude app, same screens, on his Google Calendar
// and the board's records (lib/meeting/board.ts). The board is its own page (./board/route.ts) in a frame, so its HTML,
// CSS and script stay exactly as his. The MD only.
export default async function MeetingPage() {
  await connection();
  if (!mayOpenBoard(await requireFlowUser("/management/meeting"))) redirect("/not-authorized");
  return (
    <FlowFrame>
      <iframe src="/management/meeting/board" title="Meeting board" className="block w-full flex-1 border-0" style={{ minHeight: "calc(100dvh - var(--bar, 0px) - 56px)" }} />
    </FlowFrame>
  );
}
