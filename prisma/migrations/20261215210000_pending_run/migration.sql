-- Pending dockets (Puja, 15-Dec-26): no quotation no. = not quoted yet; no costing = not costed yet.
-- The pending run works through them (newest first, Laser Tender, then purchase, then the rest) and keeps one line per docket
-- with its last outcome, so the list can say why a docket is still not costed.
CREATE TABLE IF NOT EXISTS pending_run_log (
  docket_no text PRIMARY KEY,
  outcome text NOT NULL,          -- COSTED / NOT COSTED
  note text,
  run_at timestamptz NOT NULL DEFAULT now()
);
