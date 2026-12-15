-- App docket series (Puja, 15-Dec-26): the app itself issues the docket number of every enquiry it creates (from mail or
-- the New enquiry form), in the Smartsheet series with the suffix "-A": the next number after the highest ENQ number
-- seen so far (Smartsheet's or the app's), with the financial-year part of that latest docket, e.g. ENQ-22484-25-26-A.
-- Parallel run: for a few days the team keeps entering enquiries in Smartsheet as well. When the same enquiry arrives from
-- Smartsheet, its ENQ number is stored on the app docket in smartsheet_docket_no; both rows are kept, to study the gaps.
-- Merging later = dropping the "-A" or taking the Smartsheet number, whichever is decided.

ALTER TABLE enquiry ADD COLUMN IF NOT EXISTS smartsheet_docket_no text;
CREATE INDEX IF NOT EXISTS enquiry_smartsheet_docket_no_idx ON enquiry (smartsheet_docket_no);

CREATE OR REPLACE FUNCTION next_app_docket_no() RETURNS text
    LANGUAGE plpgsql
    AS $$
DECLARE
  top bigint;
  fy text;
BEGIN
  -- one at a time: two enquiries created together must not get the same number
  PERFORM pg_advisory_xact_lock(hashtext('next_app_docket_no'));
  SELECT (substring(docket_no FROM '^ENQ-(\d+)-'))::bigint, substring(docket_no FROM '^ENQ-\d+-(\d{2}-\d{2})')
    INTO top, fy
    FROM enquiry
   WHERE docket_no ~ '^ENQ-\d+-\d{2}-\d{2}'
   ORDER BY (substring(docket_no FROM '^ENQ-(\d+)-'))::bigint DESC
   LIMIT 1;
  RETURN 'ENQ-' || (coalesce(top, 0) + 1)::text || '-' || coalesce(fy, '25-26') || '-A';
END $$;

-- Account holder master (Puja, 15-Dec-26): built from the enquiry history, the latest enquiry of each party wins.
-- The party is matched on its name without spaces and punctuation, upper case. Smartsheet filled Account Holder itself;
-- for an app docket the app fills it from this master (and the account holder's contact list from the same row).
CREATE OR REPLACE VIEW v_party_account_holder AS
SELECT DISTINCT ON (party_key) party_key, party_name, account_holder, acc_holder_contact_list, enquiry_date AS last_enquiry_date, docket_no AS last_docket_no
  FROM (SELECT upper(regexp_replace(party_name, '[^A-Za-z0-9]', '', 'g')) AS party_key, btrim(party_name) AS party_name,
               btrim(account_holder) AS account_holder, nullif(btrim(acc_holder_contact_list), '') AS acc_holder_contact_list,
               enquiry_date, docket_no, created_at
          FROM enquiry
         WHERE deleted_at IS NULL AND nullif(btrim(account_holder), '') IS NOT NULL AND nullif(btrim(party_name), '') IS NOT NULL) x
 ORDER BY party_key, enquiry_date DESC NULLS LAST, created_at DESC;

-- Fields Smartsheet computed itself, filled by the app on its own dockets (Puja, 15-Dec-26):
--   account holder      from the party master above (only when blank; again when the party is edited)
--   difference in days  entry date minus enquiry date
--   enquiries / orders since 2018  counts for the party over every enquiry held (all Smartsheet sheets + app); an order = a contract no.
--   duplicate no        earlier enquiries of the same party and utility with a same item (ERP code or item name), within 90 days
-- The client's contact details go in acc_holder_contact_list from the mail (lib/tender/mail-ingest.ts), not from the master.
-- MARKETING TEAM JOB COUNT is not filled: the account holder's job count is automated elsewhere.
CREATE OR REPLACE FUNCTION fill_app_enquiry_derived(p_docket text, p_party_changed boolean DEFAULT false) RETURNS void
    LANGUAGE sql
    AS $$
  WITH me AS (
    SELECT docket_no, upper(regexp_replace(coalesce(party_name, ''), '[^A-Za-z0-9]', '', 'g')) AS party_key,
           upper(btrim(coalesce(utility, ''))) AS utility_key, enquiry_date
      FROM enquiry WHERE docket_no = p_docket),
  counts AS (
    SELECT count(*) AS n_enq, count(*) FILTER (WHERE nullif(btrim(e.contract_no), '') IS NOT NULL) AS n_ord
      FROM enquiry e, me
     WHERE e.deleted_at IS NULL AND me.party_key <> '' AND e.enquiry_date >= DATE '2018-01-01'
       AND upper(regexp_replace(coalesce(e.party_name, ''), '[^A-Za-z0-9]', '', 'g')) = me.party_key),
  dup AS (
    SELECT string_agg(d.docket_no, ', ' ORDER BY d.enquiry_date DESC, d.docket_no) AS list
      FROM (SELECT DISTINCT e.docket_no, e.enquiry_date
              FROM enquiry e, me
             WHERE e.deleted_at IS NULL AND e.docket_no <> me.docket_no AND me.party_key <> ''
               AND upper(regexp_replace(coalesce(e.party_name, ''), '[^A-Za-z0-9]', '', 'g')) = me.party_key
               AND upper(btrim(coalesce(e.utility, ''))) = me.utility_key
               AND (me.enquiry_date IS NULL OR e.enquiry_date IS NULL OR abs(e.enquiry_date - me.enquiry_date) <= 90)
               AND EXISTS (SELECT 1 FROM enquiry_item a JOIN enquiry_item b ON b.docket_no = me.docket_no AND b.deleted_at IS NULL
                            WHERE a.docket_no = e.docket_no AND a.deleted_at IS NULL
                              AND ((nullif(btrim(split_part(a.propose_erp_item, '@', 2)), '') IS NOT NULL
                                    AND btrim(split_part(a.propose_erp_item, '@', 2)) = btrim(split_part(b.propose_erp_item, '@', 2)))
                                OR (nullif(btrim(a.party_item_name), '') IS NOT NULL
                                    AND upper(regexp_replace(a.party_item_name, '[^A-Za-z0-9]', '', 'g')) = upper(regexp_replace(b.party_item_name, '[^A-Za-z0-9]', '', 'g')))))
            ) d)
  UPDATE enquiry e
     SET account_holder = CASE WHEN p_party_changed AND m.account_holder IS NOT NULL THEN m.account_holder
                               ELSE coalesce(nullif(btrim(e.account_holder), ''), m.account_holder) END,
         difference_in_days = CASE WHEN e.entry_datetime IS NOT NULL AND e.enquiry_date IS NOT NULL
                                   THEN ((e.entry_datetime AT TIME ZONE 'Asia/Kolkata')::date - e.enquiry_date) ELSE e.difference_in_days END,
         enquiries_since_2018 = (SELECT n_enq FROM counts)::text,
         orders_since_2018 = (SELECT n_ord FROM counts)::text,
         duplicate_no = (SELECT list FROM dup)
    FROM me LEFT JOIN v_party_account_holder m ON m.party_key = me.party_key
   WHERE e.docket_no = me.docket_no AND e.master = 'dashboard' $$;

-- Item lines of an app docket (Puja, 15-Dec-26): ENQUIRY STATUS and Quotation No. come from the enquiry; STD LENGTH from the
-- standard length master (CIRCULARS "STD DRUM MAP", by the ERP code after "@"), only when the line has none.
CREATE OR REPLACE FUNCTION fill_app_item_derived(p_docket text) RETURNS void
    LANGUAGE sql
    AS $$
  UPDATE enquiry_item i
     SET enquiry_status = e.enquiry_status,
         quotation_no = coalesce(nullif(btrim(e.quotation_no), ''), i.quotation_no),
         std_length = coalesce(nullif(btrim(i.std_length), ''),
           (SELECT nullif(btrim(s.data->>'STD LENGTH (M)'), '') FROM sheet_snapshot s
             WHERE s.sheet_key = 'CIRCULARS' AND s.tab_name = 'STD DRUM MAP'
               AND btrim(s.data->>'ITEM CODE') = btrim(split_part(i.propose_erp_item, '@', 2))
             ORDER BY s.row_no LIMIT 1))
    FROM enquiry e
   WHERE i.docket_no = p_docket AND e.docket_no = i.docket_no AND i.deleted_at IS NULL AND i.master = 'dashboard' $$;

-- Parallel run, item check (Puja, 15-Dec-26): why the app's proposal differs from the item Smartsheet proposed for the same line.
ALTER TABLE enquiry_item ADD COLUMN IF NOT EXISTS proposal_compare_note text;
