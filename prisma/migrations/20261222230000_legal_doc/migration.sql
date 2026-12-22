-- Legal desk (MD, 22-Dec-26): the company app's Legal desk is an exact copy of the MD's Legal app on claude.ai, the same
-- page on the same records. Each record is kept as that app keeps it: one JSON document per (collection, id).
CREATE TABLE "legal_doc" (
    "collection" TEXT NOT NULL,
    "doc_id" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "at" BIGINT NOT NULL DEFAULT 0,
    "updated_by" TEXT,
    CONSTRAINT "legal_doc_pkey" PRIMARY KEY ("collection", "doc_id"),
    CONSTRAINT "legal_doc_collection_check" CHECK ("collection" IN ('desks', 'cards', 'runs', 'devlist'))
);
