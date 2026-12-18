import type { StageTabs } from "./index";
import { tendersTab } from "../_tenders/tab";
import { SUBMITTED_EMD_TABS } from "../_emd/submitted";

export const SUBMITTED_TABS: StageTabs = {
  bids: () => tendersTab("tx-bids", "postParticipation"),
  ...SUBMITTED_EMD_TABS,
};
