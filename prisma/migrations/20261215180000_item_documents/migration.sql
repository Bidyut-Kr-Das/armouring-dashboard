-- GTP, CSD and drum drawing (DD) per item line (Puja, 15-Dec-26).
-- Each line says whether each document is required (blank = follow the docket's GTP / CSD / DD requirement). A document is made
-- only when required, and only on a click. item_document keeps one row per click: what was asked, by whom, and the run that made it.
-- What Sunilji provided before (the Real GTP of the latest docket with the same ERP item, from the GTP sheet's Drive links) is read
-- live from gtp_smartsheet_file; nothing is copied here.

ALTER TABLE enquiry_item ADD COLUMN IF NOT EXISTS gtp_required text;
ALTER TABLE enquiry_item ADD COLUMN IF NOT EXISTS csd_required text;
ALTER TABLE enquiry_item ADD COLUMN IF NOT EXISTS dd_required text;

CREATE TABLE IF NOT EXISTS item_document (
  id bigserial PRIMARY KEY,
  item_id bigint NOT NULL,
  docket_no text NOT NULL,
  kind text NOT NULL,
  status text NOT NULL,
  gtp_record_id text,            -- gtp_docket.id, for a GTP
  gtp_run_id text,               -- gtp_auto_run.id that makes this line's GTP; its status is read live
  file_name text,
  note text,
  requested_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT item_document_kind_check CHECK (kind IN ('GTP', 'CSD', 'DD')),
  CONSTRAINT item_document_status_check CHECK (status IN ('GENERATING', 'GENERATED', 'FAILED', 'NOT BUILT'))
);
CREATE INDEX IF NOT EXISTS item_document_item_idx ON item_document (item_id, kind, id DESC);
