-- One row per run of npm run khg:sync (Capital Goods Vendor Master → schema khg): when, row counts, rows skipped and why.
CREATE TABLE khg.sync_log (
  id      serial PRIMARY KEY,
  at      timestamptz NOT NULL DEFAULT now(),
  source  text NOT NULL,
  counts  jsonb NOT NULL,
  skipped jsonb NOT NULL DEFAULT '{}'
);
