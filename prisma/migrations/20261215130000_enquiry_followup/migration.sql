-- Enquiry follow-up on WhatsApp (user, 15-Dec-26): one row per docket asked of a person, kept as the record. One 'waiting' ask
-- per person at a time; the next docket is asked only after a reply judged a real answer (lib/tender/followup.ts).
-- phone: the digits it was sent to. test: sent with ?to= (another number). reply_message_id: the WhatsApp message id, so a
-- re-delivered reply is not read again against the next ask.
CREATE TABLE "enquiry_followup" (
    "id" TEXT NOT NULL,
    "person" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "docket" TEXT NOT NULL,
    "sends" INTEGER NOT NULL DEFAULT 1,
    "first_sent_at" TIMESTAMP(3) NOT NULL,
    "last_sent_at" TIMESTAMP(3) NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'waiting',
    "reply_text" TEXT,
    "reply_at" TIMESTAMP(3),
    "reply_message_id" TEXT,
    "verdict" TEXT,
    "verdict_note" TEXT,
    "escalated_at" TIMESTAMP(3),
    "escalation_note" TEXT,
    "test" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "enquiry_followup_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "enquiry_followup_state_check" CHECK ("state" IN ('waiting', 'answered', 'closed')),
    CONSTRAINT "enquiry_followup_verdict_check" CHECK ("verdict" IN ('update', 'no_reply', 'issue'))
);
CREATE INDEX "enquiry_followup_state_person_idx" ON "enquiry_followup"("state", "person");
