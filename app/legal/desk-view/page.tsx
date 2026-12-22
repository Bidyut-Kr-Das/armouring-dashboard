import { connection } from "next/server";
import { requireFlowUser } from "../../flow/_auth";
import { FlowFrame } from "../../flow/_frame";

export const metadata = { title: "Legal desk" };
export const instant = false;

// Legal desk (MD, 22-Dec-26): the MD's Legal app on claude.ai, the exact same page (colours, tiles, buttons), here on this
// app's own records. The page is served by app/legal/desk and filled through /api/legal/docs.
export default async function LegalDeskPage() {
  await connection();
  await requireFlowUser("/legal");
  return (
    <FlowFrame>
      <iframe src="/legal/desk" title="Legal desk" className="block w-full flex-1 border-0" style={{ minHeight: "calc(100dvh - var(--bar, 0px) - 56px)" }} />
    </FlowFrame>
  );
}
