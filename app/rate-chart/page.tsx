import { FlowPage } from "@/components/flow/page";
import { NotConnected } from "@/components/ui/not-connected";
import { FlowFrame } from "../flow/_frame";

export const metadata = { title: "Rate chart" };
export const instant = false;

// 0 Logistics > Rate chart (user, 16-Dec-26): the page is in the nav; what it shows comes when the user gives the logic.
export default function RateChartPage() {
  return (
    <FlowFrame>
      <FlowPage title="Rate chart">
        <NotConnected message="Not set up yet">The logistics rate chart comes here.</NotConnected>
      </FlowPage>
    </FlowFrame>
  );
}
