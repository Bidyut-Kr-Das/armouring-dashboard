-- Laser GTP Generation Dashboard merged into this app (merge of laser-gtp-generation, 14-Dec-26).
-- Its five tables under a gtp_ prefix; its Clerk "User" table is not brought (users are ours; byUser / startedBy stay text).
-- Column names and types are the source's (its prisma/migrations 20260723110304 … 20261211120000), so `npm run gtp:copy`
-- can copy the rows exactly. Only additions: nothing existing is altered.

-- source "DocketRecord": one row per docket, joined to enquiry by docket number (docketKey), not by a foreign key.
CREATE TABLE "gtp_docket" (
    "id" TEXT NOT NULL,
    "docketNumber" TEXT,
    "utility" TEXT,
    "partyName" TEXT,
    "projectRefNo" TEXT,
    "enquiryTenderNo" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "loiNo" TEXT,
    "Project" TEXT,
    "generationVersion" INTEGER DEFAULT 0,
    "titleBlockCustomRows" JSONB,
    "titleBlockMode" TEXT DEFAULT 'standard',
    CONSTRAINT "gtp_docket_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "gtp_docket_titleBlockMode_check" CHECK ("titleBlockMode" IN ('standard', 'custom', 'none'))
);
CREATE INDEX "gtp_docket_utility_idx" ON "gtp_docket"("utility");
CREATE INDEX "gtp_docket_partyName_idx" ON "gtp_docket"("partyName");
CREATE INDEX "gtp_docket_docketNumber_idx" ON "gtp_docket"("docketNumber");

-- source "Attachment": the Excel files of a docket. url = a Vercel Blob pathname (gtp/…) or, for rows copied from the old app, a Google Drive link.
CREATE TABLE "gtp_attachment" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "type" TEXT,
    "size" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "gtp_attachment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "gtp_attachment_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "gtp_docket"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "gtp_attachment_recordId_idx" ON "gtp_attachment"("recordId");

-- source "GtpMail": one row per step of the review flow; the latest row of a docket is its stage. pdf = the exact file mailed for review.
CREATE TABLE "gtp_mail" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "sentTo" TEXT,
    "cc" TEXT,
    "byUser" TEXT,
    "messageId" TEXT,
    "fileName" TEXT,
    "pdf" BYTEA,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "gtp_mail_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "gtp_mail_stage_check" CHECK ("stage" IN ('review', 'approved', 'client')),
    CONSTRAINT "gtp_mail_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "gtp_docket"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "gtp_mail_recordId_createdAt_idx" ON "gtp_mail"("recordId", "createdAt");

-- source "AutoGtpRun": one row per click on AUTO GTP; the latest finished row of a docket is its draft.
CREATE TABLE "gtp_auto_run" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'running',
    "step" TEXT,
    "message" TEXT,
    "counts" JSONB,
    "result" JSONB,
    "pages" JSONB,
    "startedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    CONSTRAINT "gtp_auto_run_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "gtp_auto_run_status_check" CHECK ("status" IN ('running', 'done', 'failed')),
    CONSTRAINT "gtp_auto_run_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "gtp_docket"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "gtp_auto_run_recordId_createdAt_idx" ON "gtp_auto_run"("recordId", "createdAt");

-- source "SmartsheetGtp": GTP-named files attached to Sales Enquiry rows in Smartsheet (id = Smartsheet attachment id). Rewritten by every refresh.
CREATE TABLE "gtp_smartsheet_file" (
    "id" TEXT NOT NULL,
    "docketNumber" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    CONSTRAINT "gtp_smartsheet_file_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "gtp_smartsheet_file_docketNumber_idx" ON "gtp_smartsheet_file"("docketNumber");
