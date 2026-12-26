-- Automatic APP on the tender desk (user, 24-Dec-26; lib/tender-desk/auto-app.ts): what was read in one tender and what
-- the rule made of it. One row per tender examined. Additive. No foreign key: the tender tables stay as the tender
-- executive app made them, and a row whose tender is deleted is simply never read again.
CREATE TABLE IF NOT EXISTS "tender_auto_app" (
  "tender_id" INTEGER PRIMARY KEY,
  "verdict" TEXT NOT NULL CHECK ("verdict" IN ('YES', 'NO', 'LEAVE')),
  "note" TEXT NOT NULL,
  "facts" JSONB NOT NULL,
  "seen" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "applied" BOOLEAN NOT NULL DEFAULT false,
  "at" TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- It starts switched off on the Connectors page: a person switches it on once its verdicts have been looked at
-- (GET /api/jobs/tender-auto-app?preview=1, or node scripts/tender-auto-app-backtest.ts). A migration runs once, so a later
-- switch-on is not undone by this.
INSERT INTO "settings" ("key", "value", "updated_by") VALUES ('connectors_off', '["tender-auto-app"]'::jsonb, 'migration: automatic APP starts off')
ON CONFLICT ("key") DO UPDATE SET "value" = "settings"."value" || '["tender-auto-app"]'::jsonb, "updated_by" = 'migration: automatic APP starts off'
  WHERE jsonb_typeof("settings"."value") = 'array' AND NOT "settings"."value" @> '["tender-auto-app"]'::jsonb;
