import type { StageTabs } from "./index";
import { tendersTab } from "../_tenders/tab";

export const DECIDE_TABS: StageTabs = {
  approval: (sp) => tendersTab("tx-approval", "approval", sp.who),
};
