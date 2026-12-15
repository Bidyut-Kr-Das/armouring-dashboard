-- AI costing as a Google Sheet in the costing team's format (Puja, 15-Dec-26): the Drive file made for each run, made on first open.
ALTER TABLE costing_run ADD COLUMN IF NOT EXISTS drive_file_id text;
