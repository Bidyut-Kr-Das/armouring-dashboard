-- "No response" replies (user, 15-Dec-26): NR, switched off, call back, client not responding. The reply is saved to Status as the
-- latest update and the same docket is asked again the next day (resend_after); a second such reply goes to the manager
-- (no_response_count) and the ask is closed.
ALTER TABLE "enquiry_followup" ADD COLUMN "no_response_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "enquiry_followup" ADD COLUMN "resend_after" TIMESTAMP(3);
ALTER TABLE "enquiry_followup" DROP CONSTRAINT "enquiry_followup_verdict_check";
ALTER TABLE "enquiry_followup" ADD CONSTRAINT "enquiry_followup_verdict_check" CHECK ("verdict" IN ('update', 'no_reply', 'no_response', 'issue'));
