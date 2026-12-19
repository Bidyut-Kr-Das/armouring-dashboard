import type { StageTabs } from "./index";
import { tendersTab } from "../_tenders/tab";
import { BidPack } from "../_tenders/bid-pack";

export const PREPARE_TABS: StageTabs = {
  participation: () => tendersTab("tx-waiting", "home"),
  costing: () => tendersTab("tx-costing", "quotationPending"),
  declined: () => tendersTab("tx-declined", "notParticipated"),
  pack: async () => <BidPack />,
};
