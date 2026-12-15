import { FlowPage } from "@/components/flow/page";
import { ServerTable } from "@/components/table/server-table";
import { requireFlowUser } from "../../../flow/_auth";
import { FlowFrame } from "../../../flow/_frame";

export const metadata = { title: "Prospective parties by item schedule" };

/** A tile opened (Puja, 15-Dec-26): its enquiry lines, newest first; sort or filter by quantity, date, party in the table. */
export default async function ScheduleLinesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireFlowUser("/enquiry/schedules/lines");
  const sp = await searchParams;
  const schedule = typeof sp.schedule === "string" ? sp.schedule : null;
  const period = typeof sp.period === "string" && ["1 month", "6 months", "1 year"].includes(sp.period) ? sp.period : "1 year";
  return (
    <FlowFrame>
      <FlowPage title={schedule ?? "All item schedules"} subtitle={`Purchase enquiry lines of the last ${period}: the prospective parties`} back={{ href: "/enquiry/schedules", label: "Item schedules" }}>
        <ServerTable name="tq-schedule-lines" machineCode="FLOW" plant="kgp" initialFilters={{ ...(schedule ? { schedule: [schedule] } : {}), period: [period] }} />
      </FlowPage>
    </FlowFrame>
  );
}
