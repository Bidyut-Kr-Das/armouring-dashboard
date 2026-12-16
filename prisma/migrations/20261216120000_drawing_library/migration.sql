-- Saved CSDs and drum drawings (user, 16-Dec-26): a drawing made once is kept with its item code, specification and dimensions, and is
-- offered again for a later line of the same item or specification. The saved copy carries no docket number and no party name.
-- CSD: with dimensions (complete drawings only) and without dimensions. Drum drawing: with_dimensions only.
CREATE TABLE IF NOT EXISTS drawing_library (
  id bigserial PRIMARY KEY,
  kind text NOT NULL,
  item_code text NOT NULL DEFAULT '',
  item_name text NOT NULL,
  spec_key text NOT NULL DEFAULT '',        -- materials and construction, no dimensions; '' = not known
  dims_key text NOT NULL DEFAULT '',        -- every dimension of the drawing; '' = incomplete, never matches
  with_dimensions text,
  without_dimensions text,
  with_dimensions_url text,                 -- the PDF in Google Drive
  without_dimensions_url text,
  drive_error text,                         -- why it is not in Drive yet
  first_docket text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT drawing_library_kind_check CHECK (kind IN ('CSD', 'DD'))
);
CREATE UNIQUE INDEX IF NOT EXISTS drawing_library_key ON drawing_library (kind, item_code, spec_key, dims_key);
CREATE INDEX IF NOT EXISTS drawing_library_spec_idx ON drawing_library (kind, spec_key);
