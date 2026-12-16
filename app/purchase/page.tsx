import { FlowPage } from "@/components/flow/page";
import { NotConnected } from "@/components/ui/not-connected";
import { FlowFrame } from "../flow/_frame";

export const metadata = { title: "Purchase" };
export const instant = false;

// 0 Purchase (user, 16-Dec-26): the stage is in the top bar; its pages come when the user gives the logic.
export default function PurchasePage() {
  return (
    <FlowFrame>
      <FlowPage title="Purchase">
        <NotConnected message="Not set up yet">Purchase pages come here.</NotConnected>
      </FlowPage>
    </FlowFrame>
  );
}
