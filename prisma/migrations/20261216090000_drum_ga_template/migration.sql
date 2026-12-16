-- Drum GA drawings kept per drum size (Puja, 16-Dec-26): a size drawn once is reused for every later docket.
CREATE TABLE IF NOT EXISTS drum_ga_template (
  drum_key text PRIMARY KEY,
  drum_code text,
  content text NOT NULL,
  first_docket text,
  created_at timestamptz NOT NULL DEFAULT now()
);
