import type { ReactNode } from "react";
import { FIND_TABS } from "./find";
import { DECIDE_TABS } from "./decide";
import { PREPARE_TABS } from "./prepare";
import { SUBMITTED_TABS } from "./submitted";
import { RESULTS_TABS } from "./results";
import { MASTER_DATA_TABS } from "./master-data";
import { SETTINGS_TABS } from "./settings";

export type Search = Record<string, string | undefined>;
/** One tab of a stage: draws its content (one shared table, or the Overview text) from the page's search params. */
export type TabRender = (sp: Search) => Promise<ReactNode>;
export type StageTabs = Record<string, TabRender>;

/** Stage slug -> tab id -> content. Each stage's tabs are in their own file. */
export const STAGE_TABS: Record<string, StageTabs> = {
  find: FIND_TABS,
  decide: DECIDE_TABS,
  prepare: PREPARE_TABS,
  submitted: SUBMITTED_TABS,
  results: RESULTS_TABS,
  "master-data": MASTER_DATA_TABS,
  settings: SETTINGS_TABS,
};
