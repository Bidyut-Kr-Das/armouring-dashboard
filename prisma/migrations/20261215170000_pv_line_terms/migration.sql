-- PV / variable offers (Puja, 15-Dec-26).
-- 1. Each item line says whether it is a FIRM or VARIABLE offer, and keeps its own base date.
-- 2. The PV clause is kept in separate columns per line: formula (IEEMA / CACMAI), base date, terms, index rule (days code), ceiling %.
-- 3. A variable line with no base date: the mail and its attachments are checked twice; only if both checks find nothing is the
--    client asked by email. Every check and mail is logged in pv_base_date_query.
-- 4. The costing keeps, per line, the rate basis it used (DAILY RM RATES on the base date for VARIABLE, today for FIRM).

ALTER TABLE enquiry_item ADD COLUMN IF NOT EXISTS offer_basis text;
ALTER TABLE enquiry_item ADD COLUMN IF NOT EXISTS pv_formula text;
ALTER TABLE enquiry_item ADD COLUMN IF NOT EXISTS pv_terms text;
ALTER TABLE enquiry_item ADD COLUMN IF NOT EXISTS pv_index_rule text;
ALTER TABLE enquiry_item ADD COLUMN IF NOT EXISTS pv_ceiling_pct numeric;
ALTER TABLE enquiry_item ADD COLUMN IF NOT EXISTS base_date_source text;
DO $$ BEGIN
  ALTER TABLE enquiry_item ADD CONSTRAINT enquiry_item_offer_basis_check CHECK (offer_basis IS NULL OR offer_basis IN ('FIRM', 'VARIABLE'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE enquiry_item ADD CONSTRAINT enquiry_item_pv_formula_check CHECK (pv_formula IS NULL OR pv_formula IN ('IEEMA', 'CACMAI', 'OTHER'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Docket price basis text -> line basis, for lines that have none yet (existing Smartsheet text: "Firm", "Price Variation", "PV", "Variable").
UPDATE enquiry_item i SET offer_basis = CASE WHEN e.price_basis ~* '(variation|variable|\mpv\M)' THEN 'VARIABLE' WHEN e.price_basis ~* 'firm' THEN 'FIRM' END
  FROM enquiry e WHERE e.docket_no = i.docket_no AND i.offer_basis IS NULL AND e.price_basis IS NOT NULL;

CREATE TABLE IF NOT EXISTS pv_base_date_query (
  id bigserial PRIMARY KEY,
  docket_no text NOT NULL,
  thread_id text,
  to_email text,
  cc text,
  subject text,
  body text,
  check1 jsonb NOT NULL DEFAULT '{}'::jsonb,   -- text scan of the mail and attachment text
  check2 jsonb NOT NULL DEFAULT '{}'::jsonb,   -- second, independent AI re-read asking only for the base date
  status text NOT NULL,                        -- FOUND / SENT / HELD / ERROR
  note text,
  message_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  CONSTRAINT pv_base_date_query_status_check CHECK (status IN ('FOUND', 'SENT', 'HELD', 'ERROR'))
);
CREATE INDEX IF NOT EXISTS pv_base_date_query_docket_idx ON pv_base_date_query (docket_no);

ALTER TABLE item_costing ADD COLUMN IF NOT EXISTS rm_rate_policy text;
ALTER TABLE item_costing ADD COLUMN IF NOT EXISTS rm_base_date date;
