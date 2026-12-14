-- Plan vs Actual (MD 12-Dec-26, PROVISIONAL): the reason a shift supervisor gives for a planned line not met (Short,
-- Not run, Not in plan), one per plant · date · machine · order · stage, with who entered it and when. Plan comes from the
-- Production Card and the actual from the SFG dashboard production entry; neither is stored here.
CREATE TABLE "pva_reasons" (
  "id"         SERIAL PRIMARY KEY,
  "plant"      TEXT NOT NULL CHECK ("plant" IN ('kgp','dhulagori')),
  "day"        TEXT NOT NULL CHECK ("day" ~ '^\d{4}-\d{2}-\d{2}$'),
  "shift"      TEXT NOT NULL CHECK ("shift" IN ('D','N')),
  "machine"    TEXT NOT NULL,
  "prod_order" TEXT NOT NULL,
  "stage"      TEXT NOT NULL,
  "reason"     TEXT NOT NULL,
  "remark"     TEXT NOT NULL DEFAULT '',
  "entered_by" TEXT NOT NULL,
  "entered_at" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX "pva_reasons_line_key" ON "pva_reasons" ("plant", "day", "machine", "prod_order", "stage");

-- Entry reopened after the entry time limit by a section head or the MD (logged): open until `until`.
CREATE TABLE "pva_reopens" (
  "id"      SERIAL PRIMARY KEY,
  "plant"   TEXT NOT NULL CHECK ("plant" IN ('kgp','dhulagori')),
  "day"     TEXT NOT NULL CHECK ("day" ~ '^\d{4}-\d{2}-\d{2}$'),
  "shift"   TEXT NOT NULL CHECK ("shift" IN ('D','N')),
  "machine" TEXT NOT NULL, -- '*' = every machine
  "until"   TIMESTAMPTZ NOT NULL,
  "by"      TEXT NOT NULL,
  "note"    TEXT NOT NULL DEFAULT '',
  "at"      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX "pva_reopens_day_idx" ON "pva_reopens" ("plant", "day");

-- The machines a person enters Plan vs Actual reasons for, on the same per-person list as the card parts ('*' = all
-- machines: section head). Changes are logged with the parts.
ALTER TABLE "card_access" ADD COLUMN "pva_machines" TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE "card_access_log" ADD COLUMN "old_machines" TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE "card_access_log" ADD COLUMN "new_machines" TEXT[] NOT NULL DEFAULT '{}';
