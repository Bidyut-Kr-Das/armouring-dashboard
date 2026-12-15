-- AI costing vs the costing team's sheet ("Cost" upload), per docket (Puja, 15-Dec-26). One row per docket: the latest comparison.
CREATE TABLE costing_compare (
    docket_no text PRIMARY KEY,
    ai_run_id bigint,
    team_link text,
    status text NOT NULL CHECK (status IN ('ok', 'error')),
    summary text,
    max_diff_pct numeric,
    detail jsonb NOT NULL DEFAULT '{}'::jsonb,
    compared_at timestamptz NOT NULL DEFAULT now()
);
