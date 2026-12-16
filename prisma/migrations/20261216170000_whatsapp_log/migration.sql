-- WhatsApp log (user, 16-Dec-26): every message sent, every reply received and how the small AI model read it. Shown on /admin/whatsapp.
CREATE TABLE "whatsapp_log" (
    "id" BIGSERIAL NOT NULL,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "direction" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "person" TEXT,
    "docket" TEXT,
    "text" TEXT NOT NULL,
    "message_id" TEXT,
    "ok" BOOLEAN NOT NULL DEFAULT true,
    "result" TEXT,
    "verdict" TEXT,
    "ai_status" TEXT,
    "ai_note" TEXT,
    "reverse_auction" TEXT,
    "lost_still_scope" TEXT,
    "no_contact" BOOLEAN,
    CONSTRAINT "whatsapp_log_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "whatsapp_log_direction_check" CHECK ("direction" IN ('sent', 'received'))
);
CREATE UNIQUE INDEX "whatsapp_log_message_id_key" ON "whatsapp_log"("message_id");
CREATE INDEX "whatsapp_log_at_idx" ON "whatsapp_log"("at");

-- What was kept before this log: one line per ask (its text was not kept) and every reply with its verdict. enquiry_followup times are UTC.
INSERT INTO "whatsapp_log" ("at", "direction", "phone", "person", "docket", "text", "result")
SELECT first_sent_at AT TIME ZONE 'UTC', 'sent', phone, person, docket,
       'Text not kept: sent before this log began. ' || CASE WHEN escalation_note = 'target price' THEN 'Target price question' ELSE 'Follow-up' END
         || ', sent ' || sends || ' time(s), last on ' || to_char(last_sent_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH24:MI'),
       'From the follow-up record'
FROM enquiry_followup WHERE phone <> '' AND sends > 0;
INSERT INTO "whatsapp_log" ("at", "direction", "phone", "person", "docket", "text", "message_id", "result", "verdict", "ai_note")
SELECT DISTINCT ON (coalesce(reply_message_id, id)) reply_at AT TIME ZONE 'UTC', 'received', phone, person, docket, reply_text, reply_message_id, 'From the follow-up record', verdict, verdict_note
FROM enquiry_followup WHERE reply_at IS NOT NULL AND reply_text IS NOT NULL ORDER BY coalesce(reply_message_id, id), reply_at;
