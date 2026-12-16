-- Webhooks (user, 16-Dec-26): every event an outside system posts to /api/webhook/<source>, kept as sent. Additive: one new table.
CREATE TABLE "webhook_events" (
    "id" BIGSERIAL NOT NULL,
    "source" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "ref" TEXT,
    "payload" JSONB NOT NULL,
    "received_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "webhook_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "webhook_events_source_event_ref_idx" ON "webhook_events"("source", "event", "ref");
