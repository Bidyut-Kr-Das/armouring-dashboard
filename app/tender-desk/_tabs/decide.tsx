import type { StageTabs } from "./index";
import { tendersTab } from "../_tenders/tab";

export const DECIDE_TABS: StageTabs = {
  approval: () => tendersTab("tx-approval", "approval"),
};
