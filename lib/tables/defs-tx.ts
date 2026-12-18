import { TX_TENDERS_TABLES } from "./defs-tx-tenders.ts";
import { TX_MISC_TABLES } from "./defs-tx-misc.ts";
import { TX_EMD_TABLES } from "./defs-tx-emd.ts";

// The tender desk's tables (0 Marketing > Tender desk, user 18-Dec-26): the Tender Executive Dashboard's tables on the
// shared table, over migration 20261218220000_tender_executive. Names start "tx-" (read on /tender-desk, lib/access/pages.ts).
// Signed-in readers only (roles: []). tenders: tender_merged views; misc: results, AI, railways, items, SOP, activity, column
// set-up; emd: EMD tracker, BOM, type tests.
export const TX_TABLES = { ...TX_TENDERS_TABLES, ...TX_MISC_TABLES, ...TX_EMD_TABLES };
