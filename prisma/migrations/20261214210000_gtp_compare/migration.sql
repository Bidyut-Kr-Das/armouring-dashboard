-- GTP page, Compare (user, 14-Dec-26): the Real GTP file of a docket against its AUTO GTP draft, row by row, with the
-- reason for each mismatch (lib/gtp/compare.ts, written by lib/gtp/desk.ts runCompare). One row per click on Compare;
-- the newest row of a docket is the comparison shown, the older ones are kept as history.
-- "fileId" is the Smartsheet attachment id; it has no foreign key because gtp_smartsheet_file is rewritten by every refresh.
-- "runId" is the gtp_auto_run row whose draft was compared. "rows" is read by the shared table "gtp-compare-rows".
CREATE TABLE "gtp_compare" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "summary" JSONB NOT NULL,
    "rows" JSONB NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "gtp_compare_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "gtp_compare_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "gtp_docket"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "gtp_compare_recordId_createdAt_idx" ON "gtp_compare"("recordId", "createdAt");
