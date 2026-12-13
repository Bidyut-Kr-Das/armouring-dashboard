-- Production Cards folder access (MD 12-Dec-26 "individual login access"): each person, by own email ID login, sees only
-- the parts listed here (view + PDF download). "*" = all parts. The MD changes a person's parts from the app; every
-- change is kept in card_access_log with its date.
CREATE TABLE "card_access" (
  "email"      TEXT PRIMARY KEY CHECK ("email" = lower("email")),
  "name"       TEXT NOT NULL,
  "parts"      TEXT[] NOT NULL DEFAULT '{}',
  "note"       TEXT NOT NULL DEFAULT '',
  "updated_by" TEXT NOT NULL,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE "card_access_log" (
  "id"        SERIAL PRIMARY KEY,
  "email"     TEXT NOT NULL,
  "old_parts" TEXT[],
  "new_parts" TEXT[],
  "by"        TEXT NOT NULL,
  "at"        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX "card_access_log_email_idx" ON "card_access_log" ("email", "at");

-- The MD's list of 12-Dec-26 is entered in the app (Cards → Production Cards → Who sees which parts), not here:
-- the list holds people's own email IDs, which stay out of the repository.
