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
  const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
  // A tile opened with a date range (Puja, 15-Dec-26): the Enquiry date column opens filtered From..To instead of a period.
  const from = day(sp.from), to = day(sp.to);
  const ranged = !!(from || to);
  return (
    <FlowFrame>
      <FlowPage title={schedule ?? "All item schedules"} subtitle={ranged ? `Purchase enquiry lines from ${from ?? "the start"} to ${to ?? "today"}: the prospective parties` : `Purchase enquiry lines of the last ${period}: the prospective parties`} back={{ href: "/enquiry/schedules", label: "Item schedules" }}>
        <ServerTable name="tq-schedule-lines" machineCode="FLOW" plant="kgp" initialFilters={{ ...(schedule ? { schedule: [schedule] } : {}), ...(ranged ? {} : { period: [period] }) }}
          initialRange={ranged ? { enquiryDate: { ...(from && from !== "2000-01-01" ? { ge: from } : {}), ...(to ? { le: to } : {}) } } : undefined} />
      </FlowPage>
    </FlowFrame>
  );
}
