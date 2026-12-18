import type { StageTabs } from "./index";
import { tendersTab } from "../_tenders/tab";
import { BidPack } from "../_tenders/bid-pack";

export const PREPARE_TABS: StageTabs = {
  costing: () => tendersTab("tx-costing", "quotationPending"),
  pack: async () => <BidPack />,
};
