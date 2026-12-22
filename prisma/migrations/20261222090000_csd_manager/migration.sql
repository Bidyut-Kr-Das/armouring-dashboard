-- CSD Manager and CSD Executive (Deepak, 22-Dec-26; claude/CSD_MANAGER.md).
-- Additive only: two new tables. No existing table, column or row is changed or removed.
-- csd_token: one row per CSD Manager step on an item line: the clarification token (questions asked together, answers), then the
-- drawing it instructed and the checklist result (RELEASED / SENT BACK).
CREATE TABLE IF NOT EXISTS csd_token (
  id bigserial PRIMARY KEY,
  item_id bigint NOT NULL,
  docket_no text NOT NULL,
  status text NOT NULL,
  questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  checks jsonb,
  document_id text,              -- item_document.id of the drawing the Executive made
  note text,
  raised_by text NOT NULL,
  raised_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT csd_token_status_check CHECK (status IN ('OPEN', 'RELEASED', 'SENT BACK'))
);
CREATE INDEX IF NOT EXISTS csd_token_item_idx ON csd_token (item_id, id DESC);

-- csd_check_item: a mistake found on a CSD, added to the Manager's checklist so it is checked every time after.
CREATE TABLE IF NOT EXISTS csd_check_item (
  id bigserial PRIMARY KEY,
  text text NOT NULL CHECK (length(trim(text)) > 0),
  active boolean NOT NULL DEFAULT true,
  from_token bigint,
  added_by text NOT NULL,
  added_at timestamptz NOT NULL DEFAULT now()
);
