import type { StageTabs } from "./index";
import { saveResult } from "../_misc/actions";
import { deskRights, MiscTab } from "../_misc/tab";

// Results (components/v3/results/view.tsx): the submitted bids (APM yes, participated) with the result columns the source
// lets a user edit; the figures over the table are its tiles and filter it. Diffs are worked out when a value or price changes.
export const RESULTS_TABS: StageTabs = {
  results: async (sp) => {
    const { write } = await deskRights();
    return <MiscTab name="tx-results" sp={sp} edit={write ? { key: "id", save: saveResult, refresh: ["differenceBetweenRank1", "differenceBetweenRank2", "result", "tenderUpdateStatus"] } : undefined} />;
  },
};
