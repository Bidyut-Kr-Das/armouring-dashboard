-- Enquiry follow-up call-back (user, 17-Dec-26): a reply naming a day and time ("call back monday 28th dec") parks the docket
-- until that hour (India time, date and hour only); then it is asked first. Cleared by the next reply that names no new time. Additive.
ALTER TABLE "enquiry_followup" ADD COLUMN "call_back_at" TIMESTAMP(3);
