import { connection } from "next/server";
import { FlowPage } from "@/components/flow/page";
import { tableProps } from "@/components/table/server-table";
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
  return (
    <FlowFrame>
      <FlowPage title="Legal subjects" subtitle="Each case with its court, the protection in force, the next date and its open action cards">
        <SubjectsTable props={await tableProps({ name: "legal-subjects", machineCode: "LEGAL", plant: "kgp" })} mayWrite={mayEdit(user)} />
      </FlowPage>
    </FlowFrame>
  );
}
