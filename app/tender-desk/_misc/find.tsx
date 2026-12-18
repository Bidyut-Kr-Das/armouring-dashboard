import type { StageTabs } from "../_tabs";
import { saveRailway } from "./actions";
import { deskRights, MiscTab } from "./tab";

// Find > AI analysis (components/v2/ai-analysis/view.tsx): every tender's place in the AI pipeline, with the counts per state
// as the figures over the table. Not brought: the developers' "requeue" buttons and the live RabbitMQ queue panel (they
// publish jobs to the source's agents). Find > Railways (components/v2/railways/view.tsx): the register; the ERP code is
// changed by whoever may change the tender desk.
export const FIND_MISC_TABS: StageTabs = {
  ai: async (sp) => <MiscTab name="tx-ai" sp={sp} live />,
  railways: async (sp) => {
    const { write } = await deskRights();
    return <MiscTab name="tx-railways" sp={sp} edit={write ? { key: "id", save: saveRailway } : undefined} />;
  },
};
