-- Dispatch intimation to the client after invoicing (lib/sales/dispatch-notice.ts; user, 18-Dec-26): one row per invoice noticed.
CREATE TABLE "dispatch_notice" (
    "bill_no" TEXT NOT NULL,
    "notice_key" TEXT NOT NULL,
    "sent_to" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "message_id" TEXT,
    "error" TEXT,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
    CONSTRAINT "dispatch_notice_pkey" PRIMARY KEY ("bill_no"),
    CONSTRAINT "dispatch_notice_status_check" CHECK ("status" IN ('sent', 'failed'))
);
CREATE INDEX "dispatch_notice_notice_key_idx" ON "dispatch_notice"("notice_key");
