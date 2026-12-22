import { redirect } from "next/navigation";
import { connection } from "next/server";
import { mayOpenBoard } from "@/lib/meeting/board";
import { requireFlowUser } from "../../flow/_auth";
import { FlowFrame } from "../../flow/_frame";

export const metadata = { title: "Meeting board" };
export const instant = false;

// Management > Meeting (MD's mail 22-Dec-26): his Meeting Board from the Claude app, same screens. The board is its own
// page (./board/route.ts) in a frame, so its HTML, CSS and script stay exactly as his. Step 1 of his handover: made-up data.
export default async function MeetingPage() {
  await connection();
  if (!mayOpenBoard(await requireFlowUser("/management/meeting"))) redirect("/not-authorized");
  return (
    <FlowFrame>
      <p className="px-4 py-1 text-label text-ink-2 sm:px-6">Made-up data: the board does not read or change any calendar yet.</p>
      <iframe src="/management/meeting/board" title="Meeting board" className="min-h-[70dvh] w-full flex-1 border-0" />
    </FlowFrame>
  );
}
