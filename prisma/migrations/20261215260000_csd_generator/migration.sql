-- Built-in CSD generator (Puja, 15-Dec-26): the fields a person typed for the drawing, and the drawing itself (HTML with SVG).
ALTER TABLE item_document ADD COLUMN IF NOT EXISTS inputs jsonb;
ALTER TABLE item_document ADD COLUMN IF NOT EXISTS content text;
