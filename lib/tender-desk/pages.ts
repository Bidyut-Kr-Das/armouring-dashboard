// The tender desk (user, 18-Dec-26): the Tender Executive Dashboard (Laser-Power-Infra/tender-executive-dashboard, its v3
// stages) moved into 0 Marketing. One sidebar entry per stage; a stage's sections are its inner tabs (?tab=), one shared
// table each (CLAUDE.md: one table per page). Its tables are lib/tables/defs-tx-*.ts ("tx-" names), its data the tables
// of migration 20261218220000_tender_executive. Not brought: Pip (its assistant) and Links and passwords (never read).
// No SQL here: the navigation bundles this file into the browser.
import type { IconName, SideItem } from "../nav.ts";

export type TenderDeskTab = { id: string; label: string };
export type TenderDeskStage = { slug: string; label: string; icon: IconName; summary: string; tabs: TenderDeskTab[] };

export const TENDER_DESK = "/tender-desk";

export const TENDER_DESK_STAGES: TenderDeskStage[] = [
  { slug: "find", label: "Find", icon: "inbox", summary: "Every tender found, with its AI relevance, and the Railways register.",
    tabs: [{ id: "tenders", label: "Tenders" }, { id: "ai", label: "AI analysis" }, { id: "railways", label: "Railways" }] },
  { slug: "decide", label: "Decide", icon: "user-check", summary: "Tenders waiting for APP, APS and APM. APM yes moves a tender to Prepare. APP is given by the app itself where the rule is sure (our product, supply only, 10 km or more: Yes; small quantity, not our product, mixed items: No), with its reason under Auto APP; the rest is left to a person, and any APP can be changed here.",
    tabs: [{ id: "approval", label: "Waiting for APP / APS / APM" }] },
  { slug: "prepare", label: "Prepare", icon: "file-signature", summary: "APM-approved tenders: participate or not, costing, and the bid pack. Participated moves a tender to Submitted.",
    tabs: [{ id: "participation", label: "Participate or not" }, { id: "costing", label: "Costing pending" }, { id: "declined", label: "Not participated" }, { id: "pack", label: "Bid pack" }] },
  { slug: "submitted", label: "Submitted", icon: "timer", summary: "Bids submitted and waiting for their result, and the EMD tracker.",
    tabs: [{ id: "bids", label: "Submitted bids" }, { id: "emd", label: "EMD tracker" }] },
  { slug: "results", label: "Results", icon: "trophy", summary: "Opened bids: our rank, L1 and L2, and the difference.",
    tabs: [{ id: "results", label: "Results" }] },
  { slug: "master-data", label: "Master data", icon: "book", summary: "The masters the tenders draw on: BOMs, type tests and the costing items.",
    tabs: [{ id: "overview", label: "Overview" }, { id: "bom", label: "BOM" }, { id: "type-tests", label: "Type tests" }] },
  { slug: "settings", label: "Settings", icon: "user-cog", summary: "The item list, SOP, activity, column set-up, delete requests and who gets the APS list.",
    tabs: [
      { id: "items", label: "Master item list" }, { id: "sop", label: "SOP" }, { id: "activity", label: "Activity" },
      { id: "mappings", label: "Column mappings" }, { id: "indices", label: "Column order" }, { id: "groups", label: "Merged columns" },
      { id: "delete-requests", label: "Delete requests" }, { id: "aps-list", label: "APS list" },
    ] },
];

export const tenderDeskStage = (slug: string) => TENDER_DESK_STAGES.find((s) => s.slug === slug);

/** The sidebar under 0 Marketing > Tender desk. */
export const tenderDeskSide = (): SideItem[] =>
  TENDER_DESK_STAGES.map((s) => ({ label: s.label, path: `${TENDER_DESK}/${s.slug}`, icon: s.icon, abs: true }));
