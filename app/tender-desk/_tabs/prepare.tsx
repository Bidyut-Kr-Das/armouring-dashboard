import type { StageTabs } from "./index";
import { tendersTab } from "../_tenders/tab";
import { BidPack } from "../_tenders/bid-pack";

export const PREPARE_TABS: StageTabs = {
  participation: (sp) => tendersTab("tx-waiting", "home", sp.who),
  costing: (sp) => tendersTab("tx-costing", "quotationPending", sp.who),
  declined: (sp) => tendersTab("tx-declined", "notParticipated", sp.who),
  pack: async () => <BidPack />,
};
