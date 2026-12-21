-- HR > Recruitment (user, 21-Dec-26): candidates for Laser, read once from the CANDIDATE PROFILES sheet (MAIN SHEET, CATEGORY-B = LASER),
-- and each candidate's WhatsApp / mail conversation, received by POST /api/webhook/hr.
CREATE TABLE "hr_candidate" (
    "id" BIGSERIAL NOT NULL,
    "profile" TEXT,
    "call_status" TEXT,
    "source" TEXT,
    "company" TEXT NOT NULL DEFAULT 'LASER',
    "name" TEXT,
    "attachments" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "resume_title" TEXT,
    "contact" TEXT,
    "email" TEXT,
    "current_salary" TEXT,
    "expected_salary" TEXT,
    "work_experience" TEXT,
    "current_employer" TEXT,
    "current_designation" TEXT,
    "highest_education" TEXT,
    "schedule_date" DATE,
    "interview_comment" TEXT,
    "status" TEXT,
    "sheet_row" INTEGER,
    "sheet_data" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "hr_candidate_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "hr_candidate_sheet_row_key" ON "hr_candidate"("sheet_row");

CREATE TABLE "hr_candidate_thread" (
    "id" BIGSERIAL NOT NULL,
    "candidate_id" BIGINT,
    "channel" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "body" TEXT NOT NULL,
    "sent_at" TIMESTAMPTZ NOT NULL,
    "message_id" TEXT,
    "payload" JSONB NOT NULL,
    "received_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "hr_candidate_thread_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "hr_candidate_thread_channel_check" CHECK ("channel" IN ('whatsapp', 'email')),
    CONSTRAINT "hr_candidate_thread_direction_check" CHECK ("direction" IN ('in', 'out')),
    CONSTRAINT "hr_candidate_thread_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "hr_candidate"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "hr_candidate_thread_message_id_key" ON "hr_candidate_thread"("message_id");
CREATE INDEX "hr_candidate_thread_candidate_id_sent_at_idx" ON "hr_candidate_thread"("candidate_id", "sent_at");
