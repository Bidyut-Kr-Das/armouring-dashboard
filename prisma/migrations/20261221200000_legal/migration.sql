-- Legal (MD, 21-Dec-26): the subjects (cases), their action cards, the information each card waits for, and what the MD
-- wrote to the legal manager with its answer. Additive. No case data here or anywhere in the repository.
CREATE TABLE "legal_subject" (
    "id" BIGSERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "court" TEXT,
    "protection" TEXT,
    "next_date" DATE,
    "next_for" TEXT,
    "next_unknown" BOOLEAN NOT NULL DEFAULT false,
    "counsel" TEXT,
    "notes" TEXT,
    "sort" INTEGER NOT NULL DEFAULT 100,
    "ext_id" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "legal_subject_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "legal_subject_ext_id_key" ON "legal_subject"("ext_id");

CREATE TABLE "legal_card" (
    "id" BIGSERIAL NOT NULL,
    "subject_id" BIGINT NOT NULL,
    "title" TEXT NOT NULL,
    "due" DATE,
    "status" TEXT NOT NULL DEFAULT 'To do',
    "suggested" BOOLEAN NOT NULL DEFAULT false,
    "dropped" BOOLEAN NOT NULL DEFAULT false,
    "md_action" TEXT,
    "manager_action" TEXT,
    "latest" TEXT,
    "why" TEXT,
    "source" TEXT,
    "proof" TEXT,
    "attachments" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "approved_by" TEXT,
    "approved_at" TIMESTAMPTZ,
    "done_by" TEXT,
    "done_at" TIMESTAMPTZ,
    "ext_id" TEXT,
    "created_by" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "legal_card_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "legal_card_status_check" CHECK ("status" IN ('To do', 'Waiting for info', 'Waiting for approval', 'Done')),
    -- a card is closed only with its proof
    CONSTRAINT "legal_card_proof_check" CHECK ("status" <> 'Done' OR btrim(coalesce("proof", '')) <> ''),
    CONSTRAINT "legal_card_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "legal_subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "legal_card_ext_id_key" ON "legal_card"("ext_id");
CREATE INDEX "legal_card_subject_id_idx" ON "legal_card"("subject_id");

CREATE TABLE "legal_info" (
    "id" BIGSERIAL NOT NULL,
    "card_id" BIGINT NOT NULL,
    "what" TEXT NOT NULL,
    "from_whom" TEXT,
    "got" BOOLEAN NOT NULL DEFAULT false,
    "got_by" TEXT,
    "got_at" TIMESTAMPTZ,
    CONSTRAINT "legal_info_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "legal_info_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "legal_card"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "legal_info_card_id_idx" ON "legal_info"("card_id");

CREATE TABLE "legal_note" (
    "id" BIGSERIAL NOT NULL,
    "subject_id" BIGINT,
    "card_id" BIGINT,
    "kind" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "by_email" TEXT NOT NULL,
    "by_name" TEXT,
    "at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reply" TEXT,
    "reply_by" TEXT,
    "reply_at" TIMESTAMPTZ,
    "ext_id" TEXT,
    CONSTRAINT "legal_note_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "legal_note_kind_check" CHECK ("kind" IN ('Suggestion', 'Instruction')),
    -- on a subject or on a card, never both
    CONSTRAINT "legal_note_on_check" CHECK (("subject_id" IS NULL) <> ("card_id" IS NULL)),
    CONSTRAINT "legal_note_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "legal_subject"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "legal_note_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "legal_card"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "legal_note_ext_id_key" ON "legal_note"("ext_id");
CREATE INDEX "legal_note_card_id_idx" ON "legal_note"("card_id");
CREATE INDEX "legal_note_subject_id_idx" ON "legal_note"("subject_id");
