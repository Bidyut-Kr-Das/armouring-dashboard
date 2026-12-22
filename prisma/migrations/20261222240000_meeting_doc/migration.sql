-- Meeting Board (MD, 22-Dec-26): the dashboard shows the MD's Meeting Board on claude.ai, the same page on the same
-- records. Each record is kept as that app keeps it: one JSON document per (collection, id). MD only.
CREATE TABLE "meeting_doc" (
    "collection" TEXT NOT NULL,
    "doc_id" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "at" BIGINT NOT NULL DEFAULT 0,
    "updated_by" TEXT,
    CONSTRAINT "meeting_doc_pkey" PRIMARY KEY ("collection", "doc_id"),
    CONSTRAINT "meeting_doc_collection_check" CHECK ("collection" IN ('briefs', 'closed'))
);
