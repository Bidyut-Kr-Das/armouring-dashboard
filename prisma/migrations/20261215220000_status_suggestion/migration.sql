-- Status updates (Puja, 15-Dec-26): each status change is already kept in audit_log (who, when, old, new). From the second
-- status update of a docket on, an AI suggestion of what to do next, based on the last two statuses, is kept here.
CREATE TABLE IF NOT EXISTS status_suggestion (
  id bigserial PRIMARY KEY,
  docket_no text NOT NULL,
  suggestion text NOT NULL,
  why text,
  based_on jsonb NOT NULL,        -- the two statuses with their time and who wrote them
  model text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS status_suggestion_docket_idx ON status_suggestion (docket_no, id DESC);
