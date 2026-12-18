import type { StageTabs } from "./index";
import { tendersTab } from "../_tenders/tab";

export const DECIDE_TABS: StageTabs = {
  waiting: () => tendersTab("tx-waiting", "home"),
  declined: () => tendersTab("tx-declined", "notParticipated"),
};
