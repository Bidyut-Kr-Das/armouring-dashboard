import type { StageTabs } from "./index";
import { tendersTab } from "../_tenders/tab";
import { FIND_MISC_TABS } from "../_misc/find";

export const FIND_TABS: StageTabs = {
  tenders: (sp) => tendersTab("tx-tenders", "find", sp.who),
  ...FIND_MISC_TABS,
};
