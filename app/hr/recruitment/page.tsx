import { connection } from "next/server";
import { auth } from "@/auth";
import { FlowPage } from "@/components/flow/page";
import { tableProps } from "@/components/table/server-table";
import { canWrite } from "@/lib/access/pages";
import { db } from "@/lib/db";
import { CALL_STATUSES, HR_STATUSES } from "@/lib/hr/normalize";
import { requireFlowUser } from "../../flow/_auth";
import { FlowFrame } from "../../flow/_frame";
import { CandidatesTable } from "./_table";

export const metadata = { title: "Recruitment" };
export const instant = false;

/** The values in use in one hr_candidate column, most used first: a dropdown's choices. */
async function choices(column: "profile" | "source" | "status"): Promise<string[]> {
  const rows = await db.$queryRawUnsafe<{ v: string }[]>(
    `SELECT ${column} AS v FROM hr_candidate WHERE btrim(coalesce(${column}, '')) <> '' GROUP BY 1 ORDER BY count(*) DESC, 1 LIMIT 300`,
  );
  return rows.map((r) => r.v);
}

// HR > Recruitment (user, 21-Dec-26): Laser's candidates (lib/tables/defs-hr.ts), every column edited by whoever may change /hr;
// each row's files and WhatsApp / mail conversation open in a side sheet, where files are dropped to upload them to Drive.
export default async function RecruitmentPage() {
  await connection();
  await requireFlowUser("/hr/recruitment");
  const mayWrite = canWrite((await auth())?.user, "/hr");
  const [props, profile, source, status] = await Promise.all([
    tableProps({ name: "hr-candidates", machineCode: "HR", plant: "kgp" }),
    ...(["profile", "source", "status"] as const).map(choices),
  ]);
  // Company is always Laser: no dropdown. Call status and status are the fixed words (a status not yet one of them stays offered).
  const options = mayWrite ? { profile, source, callStatus: [...CALL_STATUSES], status: [...new Set([...HR_STATUSES, ...status])] } : undefined;
  return (
    <FlowFrame>
      <FlowPage title="Recruitment" subtitle="Laser's candidates, their files and their WhatsApp and mail conversations">
        <CandidatesTable props={props} options={options} />
      </FlowPage>
    </FlowFrame>
  );
}
