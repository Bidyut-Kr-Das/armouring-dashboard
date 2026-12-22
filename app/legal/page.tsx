import { connection } from "next/server";
import { FlowPage } from "@/components/flow/page";
import { tableProps } from "@/components/table/server-table";
import { db } from "@/lib/db";
import { MIRRORED_AT } from "@/lib/legal/mirror";
import { mayEdit } from "@/lib/legal/rules";
import { requireFlowUser } from "../flow/_auth";
import { FlowFrame } from "../flow/_frame";
import { SubjectsTable } from "./_subjects";

export const metadata = { title: "Legal subjects" };
export const instant = false;

// Legal (MD, 21-Dec-26): one row per subject (case or party). Who may open it: lib/access/pages.ts, checked by proxy.ts.
export default async function LegalPage() {
  await connection();
  const user = await requireFlowUser("/legal");
  // A copy of the MD's Legal app on claude.ai, which stays the main one (MD, 22-Dec-26): say when it was last copied.
  const at = (await db.setting.findUnique({ where: { key: MIRRORED_AT }, select: { value: true } }))?.value;
  const copied = typeof at === "string" ? new Date(at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : null;
  return (
    <FlowFrame>
      <FlowPage title="Legal subjects" subtitle={`Each case with its court, the protection in force, the next date and its open action cards. ${copied ? `Copy of the Legal app on claude.ai, last copied ${copied}: make changes there.` : "Not copied from the Legal app on claude.ai yet."}`}>
        <SubjectsTable props={await tableProps({ name: "legal-subjects", machineCode: "LEGAL", plant: "kgp" })} mayWrite={mayEdit(user)} />
      </FlowPage>
    </FlowFrame>
  );
}
