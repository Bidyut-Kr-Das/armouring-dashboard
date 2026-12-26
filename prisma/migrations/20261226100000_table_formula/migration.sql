-- The rows of a table one person may see, as a filter formula (user, 26-Dec-26; lib/tables/limit.ts). Set on /dev/access.
-- Starts empty: a person without a row here sees every row.
CREATE TABLE "table_formula" (
  "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "table_name" TEXT NOT NULL,
  "formula" TEXT NOT NULL,
  "updated_by" TEXT NOT NULL DEFAULT '',
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("user_id", "table_name")
);
