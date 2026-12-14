#!/usr/bin/env bash
# =============================================================================
#  KHG expansion website – database for all sheets + interlinking logic
#  Laser Power & Infra Ltd · Cable Manufacturing unit New · v1, 14-Dec-2026
#
#  What this does
#    Builds every Google Sheet of the project as built-in PostgreSQL tables
#    (schema "khg"), links them with keys, and puts the business rules in
#    views, functions and triggers, so the website does not need the sheets.
#
#  How to run (PostgreSQL 14 or newer)
#    export DATABASE_URL='postgres://<USER>:<PASSWORD>@<HOST>:5432/<DB>'
#    bash khg-website-db.sh
#
#  Safe to re-run: it drops and rebuilds schema "khg" only (asks first).
#  No passwords, tokens or keys are stored in this file.
# =============================================================================
set -euo pipefail
: "${DATABASE_URL:?Set DATABASE_URL first, e.g. export DATABASE_URL='postgres://<USER>:<PASSWORD>@<HOST>:5432/<DB>'}"

if [[ "${1:-}" != "--yes" ]]; then
  read -r -p "This drops and rebuilds schema 'khg' in the target database. Continue? (yes/no) " ok
  [[ "$ok" == "yes" ]] || { echo "Stopped."; exit 1; }
fi

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q <<'SQL'
DROP SCHEMA IF EXISTS khg CASCADE;
CREATE SCHEMA khg;
SET search_path = khg, public;

-- =====================================================================
-- 0. CONTROLLED VALUES (the dropdown lists of the sheets)
-- =====================================================================
CREATE TYPE added_by_t      AS ENUM ('Claude','ChatGPT','Manual');
CREATE TYPE vendor_group_t  AS ENUM ('cable','parts','plant','svc','ref');          -- app item groups
CREATE TYPE region_t        AS ENUM ('Bengal','India (outside Bengal)','Outside India','Location unknown');
CREATE TYPE reply_status_t  AS ENUM ('Awaiting reply','Replied','Bounced','Not applicable');
CREATE TYPE pending_type_t  AS ENUM ('Vendor asked us – we must reply','No reply from vendor – send reminder','Our own work');
CREATE TYPE pending_status_t AS ENUM ('Open','Waiting for vendor','Sent','Dropped','Done');
CREATE TYPE send_choice_t   AS ENUM ('Mail only','WhatsApp only','Mail + WhatsApp','Skip');
CREATE TYPE md_decision_t   AS ENUM ('SEND confirmed','REDRAFT','REDRAFT WITH MD SUGGESTION','NO FURTHER REMINDER','APPROVED','DROPPED');
CREATE TYPE checklist_part_t AS ENUM ('Given by MD','MD to come back');
CREATE TYPE call_result_t   AS ENUM ('Quotation promised','Will reply on mail','Call back later','Wrong number','Not interested','Not responding','Quotation sent');
CREATE TYPE channel_t       AS ENUM ('mail','whatsapp');
CREATE TYPE msg_kind_t      AS ENUM ('new_enquiry','rfq','reminder','query_reply','intro','other');
CREATE TYPE msg_status_t    AS ENUM ('draft','approved','send_authorised','queued','sent','failed','cancelled');
CREATE TYPE act_status_t    AS ENUM ('Not Started','In Progress','Blocked','On Hold','Completed');
CREATE TYPE rag_t           AS ENUM ('Green','Amber','Red','Grey');
CREATE TYPE phase_t         AS ENUM ('Current phase','Next phase');
CREATE TYPE cage_stage_t    AS ENUM ('Material clearing','Bed compaction','Vertical post grouting','Cage fabrication','Paver block laying','Paver block locking','Other');
CREATE TYPE cage_status_t   AS ENUM ('Not started','In progress','Done','On hold');
CREATE TYPE meeting_series_t AS ENUM ('Civil + shed erection + flooring','Cranes','Power distribution','Utilities','Machine layout','Drum storage cages','Land filling','Lintu shed','Extruder assembly','Expansion review','Other');
CREATE TYPE app_role_t      AS ENUM ('md','purchase','site','viewer','system');

-- =====================================================================
-- 1. MASTERS
-- =====================================================================
CREATE TABLE plant_site (                -- "Plant / site" dropdown
  code  text PRIMARY KEY,
  name  text NOT NULL UNIQUE
);

CREATE TABLE person (                    -- all "Responsible Person Master" tabs merged
  person_id   serial PRIMARY KEY,
  name        text NOT NULL UNIQUE,
  role        text,
  app_role    app_role_t NOT NULL DEFAULT 'viewer',
  whatsapp    text CHECK (whatsapp ~ '^[0-9]{10,13}$'),   -- digits only
  email       text                                        -- copied exactly from a real mail record
);

CREATE TABLE subject (                   -- one subject = one tracker = one app; never mixed
  code        text PRIMARY KEY,          -- e.g. 'LAYOUT','CRANES','EXTRUDER','LINTU','LANDFILL','CAGES','POWER','PURCHASE'
  name        text NOT NULL,
  sheet_id    text,                      -- source Google Sheet id
  app_url     text
);

CREATE TABLE sheet_map (                 -- where every table came from (for import and audit)
  sheet_id    text NOT NULL,
  tab_name    text NOT NULL,
  target      text NOT NULL,             -- table or view in schema khg
  note        text,
  PRIMARY KEY (sheet_id, tab_name)
);

-- =====================================================================
-- 2. PURCHASE SYSTEM  (Capital Goods Vendor Master 1P3jGiGkRa4I_MLQy1l4OEd8cq5tOSa3tdZywUzscdD0)
-- =====================================================================
CREATE TABLE vendor_category (           -- one row per vendor TAB (Cable Machinery, EOT Cranes, ...)
  category_id serial PRIMARY KEY,
  tab_name    text NOT NULL UNIQUE,
  grp         vendor_group_t,            -- NULL = shown under "New tabs"
  is_service  boolean NOT NULL DEFAULT false,
  excluded_of int REFERENCES vendor_category,   -- "... – Excluded" tabs point to their parent
  sort_order  int
);

CREATE TABLE vendor (                    -- one company, whatever tabs it appears in
  vendor_id      serial PRIMARY KEY,
  company        text NOT NULL,
  city           text,
  state          text,                   -- or province for China
  country        text DEFAULT 'India',
  phone          text,                   -- never an IndiaMART 080/079 call-forward number
  email          text,                   -- ';' separated if several; copied exactly
  website        text,
  contact_person text,
  address        text,
  source_url     text,                   -- page where the vendor was found (mandatory for new rows)
  found_via      text,                   -- IndiaMART, TradeIndia, Firecrawl, ...
  added_by       added_by_t NOT NULL DEFAULT 'Claude',
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT no_indiamart_virtual CHECK (phone IS NULL OR phone !~ '^(\+91[ -]?)?0?(80|79)[0-9]{8}$')
);
CREATE UNIQUE INDEX vendor_company_uq ON vendor (lower(regexp_replace(company,'[^a-zA-Z0-9]','','g')));

CREATE TABLE vendor_listing (            -- a vendor row inside a vendor tab
  listing_id   serial PRIMARY KEY,
  vendor_id    int NOT NULL REFERENCES vendor ON DELETE CASCADE,
  category_id  int NOT NULL REFERENCES vendor_category,
  sno          int,
  what_they_make text,                   -- Machines made / Products / Services / What they do
  priority     text,                     -- 'A – local', 'High', ...
  status       text,                     -- 'Enquiry not sent', 'Email ready', 'New lead', ...
  remarks      text,
  attrs        jsonb NOT NULL DEFAULT '{}',  -- tab-specific columns, e.g. {"Spooler":"Yes","Take-up":"Yes","Pay-off":"No",
                                              --  "Max kW":"222","IEC B5/B14 input":"Yes","Distance km":0,"Service category":"..."}
  added_by     added_by_t NOT NULL DEFAULT 'Claude',
  added_on     date NOT NULL DEFAULT current_date,
  UNIQUE (vendor_id, category_id)
);

CREATE TABLE service_engineer (          -- tab "Extruder Service Engineers" (individuals; no contact without MD approval)
  engineer_id  serial PRIMARY KEY,
  name         text NOT NULL,
  city text, state text,
  last_company text, skills text, experience text,
  phone text, email text, profile_url text,
  fit text, remarks text,
  added_by     added_by_t NOT NULL DEFAULT 'Claude'
);

CREATE TABLE requirement (               -- an RFQ / enquiry subject, e.g. 'Caterpillar + Portal', 'EOT Cranes (CCV building)'
  requirement_id serial PRIMARY KEY,
  name         text NOT NULL UNIQUE,     -- as shown in the app
  mail_type    text UNIQUE,              -- value used in Mail Log, e.g. 'RFQ – EOT Cranes'
  category_id  int REFERENCES vendor_category,
  subject_code text REFERENCES subject,
  plant_site   text REFERENCES plant_site,   -- tab "App – Requirement Site"
  quotes_due   date,
  on_hold      boolean NOT NULL DEFAULT false,  -- e.g. geared motor held, revised crane RFQ on hold
  site_updated_on date, site_updated_by text
);

CREATE TABLE mail_log (                  -- tab "Mail Log" – written by n8n only
  sno           serial PRIMARY KEY,
  sent_at       timestamptz,             -- blank in old rows -> use thread_first_mail_at()
  vendor_id     int REFERENCES vendor,
  company       text NOT NULL,           -- as written in the mail
  sent_to       text NOT NULL,
  mail_type     text NOT NULL,           -- 'Intro – Batch 1', 'RFQ – Spooler DIN 500', ...
  requirement_id int REFERENCES requirement,
  sent_from     text NOT NULL DEFAULT 'purchase3@laserpowerinfra.com',
  status        text NOT NULL DEFAULT 'Sent',  -- Sent / Failed
  gmail_thread_id text UNIQUE,           -- THE KEY that links everything in purchase
  reply_status  reply_status_t NOT NULL DEFAULT 'Awaiting reply',
  reply_at      timestamptz
);

CREATE TABLE rfq_vendor (                -- tab "App – RFQ Vendors" (status overrides per thread)
  gmail_thread_id text PRIMARY KEY REFERENCES mail_log(gmail_thread_id),
  our_status    text,                    -- Offer received / Shortlisted / Rejected / Query dropped / ...
  offer_price   numeric(14,2),           -- Rs ex-GST, total
  next_action   text,
  remarks       text,
  delivery_period text,                  -- col K
  payment_terms text,                    -- col L
  representative text,                   -- col N 'name – mobile'
  last_reminder_sent timestamptz,        -- col J
  updated_on    timestamptz NOT NULL DEFAULT now(),
  updated_by    text
);

CREATE TABLE rfq_item_price (            -- col M 'item | qty | rate ; ...' split into rows (Rs each, ex-GST)
  gmail_thread_id text NOT NULL REFERENCES rfq_vendor ON DELETE CASCADE,
  item          text NOT NULL,           -- Pay-off / Take-up / Caterpillar entry / Spooler / ...
  qty           numeric NOT NULL DEFAULT 1,
  rate_each     numeric(14,2) NOT NULL,
  PRIMARY KEY (gmail_thread_id, item)
);

CREATE TABLE quotation (                 -- tab "App – Quotations" (n8n RpSVrFQsNnHr7Rvo)
  quotation_id  serial PRIMARY KEY,
  gmail_thread_id text NOT NULL REFERENCES mail_log(gmail_thread_id),
  file_name     text, file_link text,    -- Drive folder "Capital Goods RFQ – Vendor Quotations"
  received_on   timestamptz, from_addr text, pdf_text_start text
);

CREATE TABLE vendor_signature (          -- tab "App – Vendor Contacts" (n8n rffgCABokifoMxrA, read-only)
  gmail_thread_id text PRIMARY KEY REFERENCES mail_log(gmail_thread_id),
  company text, from_addr text, mail_text_end text
);

CREATE TABLE pending_item (              -- tab "App – Pending Items"
  pending_id    text PRIMARY KEY CHECK (pending_id ~ '^P[0-9]+$'),
  title         text NOT NULL,           -- "Pending item"
  vendor_id     int REFERENCES vendor,
  requirement_id int REFERENCES requirement,
  subject_code  text REFERENCES subject,
  ptype         pending_type_t NOT NULL,
  status        pending_status_t NOT NULL DEFAULT 'Open',
  gmail_thread_id text REFERENCES mail_log(gmail_thread_id),  -- kept in col F today
  needs_md_input boolean NOT NULL DEFAULT false,               -- "⚠ Needs MD input" / [MD INPUT] in draft
  decision_note text,
  mail_draft    text,                    -- col J
  whatsapp_draft text,                   -- col K
  send_choice   send_choice_t,           -- col L (MD)
  md_decision   md_decision_t,           -- col M (MD, from app buttons)
  md_suggestion text,                    -- col N
  updated_on    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE md_checklist (              -- tab "App – MD Checklist"
  item_id   text PRIMARY KEY CHECK (item_id ~ '^[GR][0-9]+$'),   -- G = given by MD, R = MD to come back
  part      checklist_part_t NOT NULL,
  item      text NOT NULL,
  subject   text,
  pending_id text REFERENCES pending_item,
  item_date date NOT NULL DEFAULT current_date,
  ticked    boolean NOT NULL DEFAULT false,
  ticked_on timestamptz,
  note      text
);

CREATE TABLE md_standard_answer (        -- answers the MD has fixed for repeat vendor questions
  topic  text PRIMARY KEY,
  answer text NOT NULL
);

-- ---------- Call list (sheet 174Ba3ki1kPju6G8zBIA8-RZ122hPlJAaRmjjsZFPN2I) ----------
CREATE TABLE control (                   -- tab "Control": the Stop switch and settings; only MD may change
  key        text PRIMARY KEY,
  value      text NOT NULL,
  changed_on timestamptz NOT NULL DEFAULT now(),
  changed_by text NOT NULL
);

CREATE TABLE call_log (                  -- tabs "Call Log" + master "App – Call Log"
  call_log_id  serial PRIMARY KEY,
  logged_at    timestamptz NOT NULL DEFAULT now(),
  gmail_thread_id text NOT NULL REFERENCES mail_log(gmail_thread_id),   -- "Call ID" = thread id
  phone_called text,
  result       call_result_t NOT NULL,
  promised_date date,
  vendor_said  text,
  called_by    text NOT NULL,
  copied_to_master timestamptz
);

CREATE TABLE alert (                     -- tab "App – Alerts"
  alert_id serial PRIMARY KEY,
  at       timestamptz NOT NULL DEFAULT now(),
  atype    text NOT NULL,                -- 'Daily refresh', 'Stop switch', 'Send limit', ...
  message  text NOT NULL,
  source   text NOT NULL                 -- 'n8n call list job', 'App', ...
);

-- ---------- Every outward message (mail + WhatsApp) ----------
CREATE TABLE outbound_message (
  msg_id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel       channel_t NOT NULL,
  kind          msg_kind_t NOT NULL,
  pending_id    text REFERENCES pending_item,
  vendor_id     int REFERENCES vendor,
  gmail_thread_id text REFERENCES mail_log(gmail_thread_id),   -- reply in thread when set
  to_address    text NOT NULL,           -- email, or WhatsApp digits with country code
  subject       text,
  body          text NOT NULL,
  status        msg_status_t NOT NULL DEFAULT 'draft',
  approved_by   text, approved_at timestamptz,                 -- app "Approve" (NOT a send)
  send_authorised_by text, send_authorised_at timestamptz,     -- MD's final word "send"
  sent_at       timestamptz,
  n8n_workflow  text,                    -- 8TXZ8tNXZ8uNWYFB / PktorIIsNCV1VWow / FygBKU0gY6oqIZNP / HfEcz7bn0uciwMLV
  n8n_execution text,
  error         text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (channel <> 'whatsapp' OR to_address ~ '^[0-9]{11,13}$'),
  CHECK (body !~ '\[MD INPUT')                                  -- unresolved MD input can never be sent
);

CREATE TABLE change_log (                -- tab "App – Change Log" (filled by trigger)
  change_id  bigserial PRIMARY KEY,
  at         timestamptz NOT NULL DEFAULT now(),
  tbl        text NOT NULL,
  row_key    text NOT NULL,
  what       text NOT NULL,
  old_val    jsonb,
  new_val    jsonb,
  by_user    text
);

-- =====================================================================
-- 3. GATED PROJECT TRACKERS
--    Expansion tracker 1Z4slaGeYNXHO0glHS5lZZvkIzJuZLKemWgB5myIfvPo
--    Extruder tracker  1RJXMlI7NsO7Out5jFXDyEMMPJdDrGHeXm0ETG6DIkPI
--    Land filling      1U_iSHSeLGB8F7cBdZ1k80p_9jenkPCBv91ea55My64o
--    (same pattern: Gate Master -> Tracker/Activities -> Items -> Notes -> Meeting Updates)
-- =====================================================================
CREATE TABLE gate (
  subject_code text NOT NULL REFERENCES subject,
  gate_code    text NOT NULL,            -- G1, G2, ...
  gate_name    text NOT NULL,
  covers       text,
  PRIMARY KEY (subject_code, gate_code)
);

CREATE TABLE activity (                  -- tabs "Tracker" / "Activities"
  subject_code text NOT NULL REFERENCES subject,
  activity_id  text NOT NULL,            -- G1-01, G3-02, LF11, MTG-44 ...
  gate_code    text,
  title        text NOT NULL,            -- Activity / Milestone
  workstream text, department text, area text, priority text,
  scope        text,                     -- Scope / Immediate Next Step
  responsible  text REFERENCES person(name) ON UPDATE CASCADE,
  vendor_agency text,                    -- Vendor / Agency / Contractor
  depends_on   text[] NOT NULL DEFAULT '{}',   -- Activity IDs (same subject)
  needs        text,                     -- main blocker type
  planned_start date, planned_finish date,
  actual_start  date, actual_finish  date,
  status       act_status_t NOT NULL DEFAULT 'Not Started',
  completed_qty numeric, unit text,
  blocker      text, next_action text, next_action_due date,
  source_ref   text, remarks text, last_meeting_update text,
  PRIMARY KEY (subject_code, activity_id),
  FOREIGN KEY (subject_code, gate_code) REFERENCES gate
);

CREATE TABLE item_required (             -- tab "Items Required" / LF "Requirements"
  subject_code text NOT NULL REFERENCES subject,
  item_id      text NOT NULL,            -- I01 ... (LF uses activity id)
  activity_id  text,
  item         text NOT NULL,
  specification text, available_actual text, unit text,
  required_qty  numeric, available_qty numeric,
  balance_qty   numeric GENERATED ALWAYS AS (coalesce(required_qty,0) - coalesce(available_qty,0)) STORED,
  confirmed_rate numeric,               -- LF Requirements
  estimated_amount numeric GENERATED ALWAYS AS (coalesce(required_qty,0) * coalesce(confirmed_rate,0)) STORED,
  required_by  date, procurement_status text, expected_arrival date,
  responsible  text, vendor text, remarks text,
  phase        phase_t NOT NULL DEFAULT 'Next phase',   -- Current only when the MD names it current
  PRIMARY KEY (subject_code, item_id),
  FOREIGN KEY (subject_code, activity_id) REFERENCES activity
);

CREATE TABLE discussion_note (           -- extruder tab "Discussion Notes" (every discussion point is logged)
  subject_code text NOT NULL REFERENCES subject,
  note_id      text NOT NULL,            -- D01 ...
  note_date    date NOT NULL,
  topic text, linked_ids text[], discussed text NOT NULL,
  decision_status text, owner text, next_step text, source text,
  supersedes   text,                     -- e.g. D15 supersedes D12
  PRIMARY KEY (subject_code, note_id)
);

CREATE TABLE meeting (
  meeting_id   serial PRIMARY KEY,
  series       meeting_series_t NOT NULL,
  subject_code text REFERENCES subject,
  starts_at    timestamptz NOT NULL,     -- series meetings are after 12 noon IST
  attendees    text[],
  agenda       text,
  recording_url text, transcript_url text,
  next_meeting_at timestamptz            -- each meeting fixes its next date
);

CREATE TABLE meeting_update (            -- tab "Meeting Updates" (filled by n8n IF8NgsJPKg4IhllZ, approved by MD)
  update_id    serial PRIMARY KEY,
  subject_code text NOT NULL REFERENCES subject,
  meeting_id   int REFERENCES meeting,
  meeting_date date NOT NULL,
  activity_id  text NOT NULL,            -- 'SUMMARY' or an activity / cage id
  activity     text,
  update_text  text NOT NULL,
  approve      boolean NOT NULL DEFAULT false,
  approved_by  text,
  applied_on   timestamptz              -- when copied into activity.last_meeting_update
);

CREATE TABLE question_answer (           -- tab "Questions & Answers" + subject apps' "questions for MD"
  q_id         serial PRIMARY KEY,
  subject_code text NOT NULL REFERENCES subject,
  asked_on     date NOT NULL DEFAULT current_date,
  asked_by     text, activity_id text,
  question     text NOT NULL,
  recommendation text,
  answer       text, answered_on date,
  status       text GENERATED ALWAYS AS (CASE WHEN answer IS NULL THEN 'Open' ELSE 'Answered' END) STORED
);

-- ---------- Land filling only ----------
CREATE TABLE lf_daily_entry (            -- LF tab "Daily Entries" (one row = one vehicle / bill)
  entry_id     serial PRIMARY KEY,
  entry_date   date NOT NULL,
  activity_id  text NOT NULL,
  subject_code text NOT NULL DEFAULT 'LANDFILL' REFERENCES subject,
  material     text NOT NULL, cost_class text, supplier text,
  vehicle_ref  text, quantity numeric NOT NULL, unit text NOT NULL,
  rate         numeric NOT NULL, freight numeric NOT NULL DEFAULT 0,
  amount       numeric GENERATED ALWAYS AS (quantity * rate + freight) STORED,
  responsible  text, evidence_link text, remarks text,
  FOREIGN KEY (subject_code, activity_id) REFERENCES activity
);

-- ---------- Boundary wall (1NgEAbIgtXvXDNQ4e_A6eegPMLV5Ryb3gT8ZscOz8FoQ) ----------
CREATE TABLE wall_segment (              -- tab "Segment Survey"
  segment_no int PRIMARY KEY,
  from_mark text, to_mark text, length_m numeric NOT NULL, height_m numeric,
  side text, wall_exists boolean, wall_type text, condition text, foundation_visible boolean,
  action text CHECK (action IN ('Keep as is','Repair','Demolish & rebuild','New wall')),
  photo_link text, remarks text
);

CREATE TABLE wall_quotation (            -- tab "Quotations"
  wq_id serial PRIMARY KEY,
  vendor text NOT NULL, quotation_date date, wall_type text,
  length_m numeric, amount numeric,
  per_metre numeric GENERATED ALWAYS AS (CASE WHEN length_m > 0 THEN round(amount/length_m) END) STORED,
  gst_included text, validity_days int, completion_days int, file_link text, remarks text
);

-- ---------- Drum storage cages (1gdGL6EyRxwMEH_vsffEFro1eByzE4yZP82EWYyXzI34) ----------
CREATE TABLE cage (
  cage_id     text PRIMARY KEY CHECK (cage_id IN ('A','B','C','M')),
  holder      text REFERENCES person(name) ON UPDATE CASCADE,   -- responsible for damage repairs
  handed_over_on date,
  planned_handover date
);

CREATE TABLE cage_work (                 -- tab "Cage Work"
  sr_no       serial PRIMARY KEY,
  cage_id     text NOT NULL REFERENCES cage,
  stage       cage_stage_t NOT NULL,
  description text, contractor text, responsible text,
  start_date  date, target_date date,
  status      cage_status_t NOT NULL DEFAULT 'Not started',
  done_date   date, remarks text, last_meeting_update text
);

-- =====================================================================
-- 4. FUNCTIONS (shared logic)
-- =====================================================================
-- Gmail thread id -> first mail time (used when Mail Log date is blank)
CREATE FUNCTION thread_first_mail_at(tid text) RETURNS timestamptz
LANGUAGE sql IMMUTABLE AS $$
  SELECT to_timestamp((('x' || lpad(tid,16,'0'))::bit(64)::bigint >> 20) / 1000.0)
$$;

-- Wait before a vendor is due for a call: 3 h trial until 15-Dec-2026 night IST, then 2 days
CREATE FUNCTION call_wait(at_time timestamptz DEFAULT now()) RETURNS interval
LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN at_time < timestamptz '2026-12-16 00:00+05:30' THEN interval '3 hours'
              ELSE interval '2 days' END
$$;

-- Vendor region label used on vendor tiles
CREATE FUNCTION region_of(state text, country text) RETURNS region_t
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN country IS NOT NULL AND country <> 'India' THEN 'Outside India'::region_t
    WHEN state ILIKE '%bengal%' THEN 'Bengal'::region_t
    WHEN state IS NOT NULL AND state <> '' THEN 'India (outside Bengal)'::region_t
    ELSE 'Location unknown'::region_t END
$$;

-- Is the Stop switch off?
CREATE FUNCTION jobs_running() RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce((SELECT value = 'Running' FROM control WHERE key = 'call_list_switch'), false)
$$;

-- WhatsApp daily cap: 20 on the first sending day, 50 on the second, then 100
CREATE FUNCTION whatsapp_daily_cap(on_day date DEFAULT current_date) RETURNS int
LANGUAGE sql STABLE AS $$
  WITH d AS (SELECT count(DISTINCT (sent_at AT TIME ZONE 'Asia/Kolkata')::date) n
             FROM outbound_message WHERE channel='whatsapp' AND status='sent'
               AND (sent_at AT TIME ZONE 'Asia/Kolkata')::date < on_day)
  SELECT CASE WHEN n = 0 THEN 20 WHEN n = 1 THEN 50 ELSE 100 END FROM d
$$;

-- =====================================================================
-- 5. GUARDRAIL TRIGGERS
-- =====================================================================
-- (a) A message can move to queued/sent only after: MD approval + MD's final "send" word;
--     for pending items, md_decision must be 'SEND confirmed' and the channel must match send_choice.
CREATE FUNCTION trg_outbound_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p pending_item; sent_today int; per_vendor int;
BEGIN
  IF NEW.status IN ('send_authorised','queued','sent') THEN
    IF NEW.approved_at IS NULL THEN
      RAISE EXCEPTION 'Not approved: % cannot be sent', NEW.msg_id; END IF;
    IF NEW.status IN ('queued','sent') AND NEW.send_authorised_at IS NULL THEN
      RAISE EXCEPTION 'Approve is not send: MD has not said send for %', NEW.msg_id; END IF;
    IF NEW.pending_id IS NOT NULL THEN
      SELECT * INTO p FROM pending_item WHERE pending_id = NEW.pending_id;
      IF p.md_decision IS DISTINCT FROM 'SEND confirmed' AND p.md_decision IS DISTINCT FROM 'APPROVED' THEN
        RAISE EXCEPTION 'Pending % is not SEND confirmed', p.pending_id; END IF;
      IF p.needs_md_input THEN
        RAISE EXCEPTION 'Pending % still needs MD input', p.pending_id; END IF;
      IF p.send_choice = 'Skip'
         OR (p.send_choice = 'Mail only' AND NEW.channel = 'whatsapp')
         OR (p.send_choice = 'WhatsApp only' AND NEW.channel = 'mail') THEN
        RAISE EXCEPTION 'Channel % not chosen by MD for %', NEW.channel, p.pending_id; END IF;
    END IF;
    IF NEW.channel = 'whatsapp' AND NEW.status = 'queued' THEN
      IF NOT jobs_running() THEN RAISE EXCEPTION 'Stop switch is on'; END IF;
      IF extract(hour FROM now() AT TIME ZONE 'Asia/Kolkata') NOT BETWEEN 10 AND 18 THEN
        RAISE EXCEPTION 'Outside working hours (10:00–18:59 IST)'; END IF;
      SELECT count(*) INTO sent_today FROM outbound_message
       WHERE channel='whatsapp' AND status IN ('queued','sent')
         AND (coalesce(sent_at,created_at) AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date;
      IF sent_today >= whatsapp_daily_cap() THEN RAISE EXCEPTION 'WhatsApp daily limit reached'; END IF;
      SELECT count(*) INTO per_vendor FROM outbound_message
       WHERE channel='whatsapp' AND status IN ('queued','sent') AND vendor_id = NEW.vendor_id
         AND (coalesce(sent_at,created_at) AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date;
      IF per_vendor >= 1 THEN RAISE EXCEPTION 'Only one WhatsApp per vendor per day'; END IF;
      IF EXISTS (SELECT 1 FROM mail_log WHERE gmail_thread_id = NEW.gmail_thread_id AND reply_status='Replied') THEN
        RAISE EXCEPTION 'Vendor has replied: stop'; END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER outbound_guard BEFORE INSERT OR UPDATE ON outbound_message
  FOR EACH ROW EXECUTE FUNCTION trg_outbound_guard();

-- (b) Only the MD may change the Stop switch / control values
CREATE FUNCTION trg_control_md_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.role', true) IS DISTINCT FROM 'md' THEN
    RAISE EXCEPTION 'Only the MD can change control values (set app.role = md in the MD session)';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  INSERT INTO alert(atype, message, source)
  VALUES ('Stop switch', format('%s changed from %s to %s by %s', NEW.key,
          CASE WHEN TG_OP='UPDATE' THEN OLD.value END, NEW.value, NEW.changed_by), 'App');
  RETURN NEW;
END $$;
CREATE TRIGGER control_md_only BEFORE INSERT OR UPDATE OR DELETE ON control
  FOR EACH ROW EXECUTE FUNCTION trg_control_md_only();

-- (c) Change log for the app tables
CREATE FUNCTION trg_change_log() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE k text;
BEGIN
  k := coalesce(to_jsonb(NEW)->>TG_ARGV[0], to_jsonb(OLD)->>TG_ARGV[0]);
  INSERT INTO change_log(tbl,row_key,what,old_val,new_val,by_user)
  VALUES (TG_TABLE_NAME, k, TG_OP,
          CASE WHEN TG_OP<>'INSERT' THEN to_jsonb(OLD) END,
          CASE WHEN TG_OP<>'DELETE' THEN to_jsonb(NEW) END,
          current_setting('app.user', true));
  RETURN coalesce(NEW, OLD);
END $$;
CREATE TRIGGER log_rfq_vendor   AFTER INSERT OR UPDATE OR DELETE ON rfq_vendor   FOR EACH ROW EXECUTE FUNCTION trg_change_log('gmail_thread_id');
CREATE TRIGGER log_pending_item AFTER INSERT OR UPDATE OR DELETE ON pending_item FOR EACH ROW EXECUTE FUNCTION trg_change_log('pending_id');
CREATE TRIGGER log_md_checklist AFTER INSERT OR UPDATE OR DELETE ON md_checklist FOR EACH ROW EXECUTE FUNCTION trg_change_log('item_id');
CREATE TRIGGER log_requirement  AFTER INSERT OR UPDATE OR DELETE ON requirement  FOR EACH ROW EXECUTE FUNCTION trg_change_log('name');

-- (d) Sent message -> Mail Log row (mail) and reminder date on RFQ vendor
CREATE FUNCTION trg_after_sent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'sent' AND OLD.status IS DISTINCT FROM 'sent' THEN
    IF NEW.kind = 'reminder' AND NEW.gmail_thread_id IS NOT NULL THEN
      INSERT INTO rfq_vendor(gmail_thread_id,last_reminder_sent,updated_by)
      VALUES (NEW.gmail_thread_id, NEW.sent_at, 'n8n')
      ON CONFLICT (gmail_thread_id) DO UPDATE SET last_reminder_sent = EXCLUDED.last_reminder_sent, updated_on = now();
    END IF;
    IF NEW.pending_id IS NOT NULL THEN
      UPDATE pending_item SET status = 'Sent', updated_on = now() WHERE pending_id = NEW.pending_id;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER after_sent AFTER UPDATE ON outbound_message FOR EACH ROW EXECUTE FUNCTION trg_after_sent();

-- (e) Approved meeting update -> copied into the activity's "Last Meeting Update"
CREATE FUNCTION trg_apply_meeting_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.approve AND NEW.applied_on IS NULL AND NEW.activity_id <> 'SUMMARY' THEN
    UPDATE activity SET last_meeting_update = to_char(NEW.meeting_date,'DD-Mon-YYYY') || ': ' || NEW.update_text
     WHERE subject_code = NEW.subject_code AND activity_id = NEW.activity_id;
    UPDATE cage_work SET last_meeting_update = to_char(NEW.meeting_date,'DD-Mon-YYYY') || ': ' || NEW.update_text
     WHERE NEW.subject_code = 'CAGES' AND cage_id = NEW.activity_id;
    NEW.applied_on := now();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER apply_meeting_update BEFORE INSERT OR UPDATE ON meeting_update
  FOR EACH ROW EXECUTE FUNCTION trg_apply_meeting_update();

-- (f) Every pending item gets an MD Checklist row so nothing is dropped
CREATE FUNCTION trg_pending_to_checklist() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO md_checklist(item_id, part, item, subject, pending_id)
  VALUES ('G' || (SELECT coalesce(max(substr(item_id,2)::int),0)+1 FROM md_checklist WHERE item_id LIKE 'G%'),
          'Given by MD', NEW.title, NEW.subject_code, NEW.pending_id)
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER pending_to_checklist AFTER INSERT ON pending_item
  FOR EACH ROW WHEN (NEW.ptype = 'Our own work') EXECUTE FUNCTION trg_pending_to_checklist();

-- =====================================================================
-- 6. VIEWS (what each app page / sheet tab shows)
-- =====================================================================
-- Mail Log with real first-mail time
CREATE VIEW v_mail AS
SELECT m.*, coalesce(m.sent_at, thread_first_mail_at(m.gmail_thread_id)) AS first_mail_at
FROM mail_log m;

-- "App – Reminder List": RFQ mails with no reply
CREATE VIEW v_reminder_list AS
SELECT m.mail_type AS rfq, m.company, m.sent_to, m.first_mail_at, m.gmail_thread_id,
       v.phone AS phone_in_vendor_tab,
       coalesce(r.our_status, 'No reply') AS status_in_app,
       r.last_reminder_sent
FROM v_mail m
LEFT JOIN vendor v     ON v.vendor_id = m.vendor_id
LEFT JOIN rfq_vendor r ON r.gmail_thread_id = m.gmail_thread_id
LEFT JOIN requirement q ON q.requirement_id = m.requirement_id
WHERE m.mail_type LIKE 'RFQ%' AND m.status = 'Sent' AND m.reply_status = 'Awaiting reply'
  AND coalesce(q.on_hold,false) = false;

-- Times a vendor thread was "Not responding"
CREATE VIEW v_not_responding_count AS
SELECT gmail_thread_id, count(*) FILTER (WHERE result = 'Not responding') AS times_not_responding,
       max(logged_at) AS last_call_on,
       (array_agg(result ORDER BY logged_at DESC))[1] AS last_call_result,
       (array_agg(promised_date ORDER BY logged_at DESC))[1] AS promised_date
FROM call_log GROUP BY gmail_thread_id;

-- "Calls Due": no reply 2 days (trial 3 h) after first mail or last reminder; Stop switch honoured
CREATE VIEW v_calls_due AS
SELECT l.gmail_thread_id AS call_id, l.rfq, l.company, v.contact_person, l.phone_in_vendor_tab AS phone,
       l.sent_to AS mail_sent_to, l.first_mail_at::date AS first_mail_on,
       l.last_reminder_sent::date AS reminder_sent_on,
       (current_date - greatest(l.first_mail_at, coalesce(l.last_reminder_sent, l.first_mail_at))::date) AS days_since_last_mail,
       CASE WHEN l.last_reminder_sent IS NULL THEN 'No reply after first mail' ELSE 'No reply after reminder' END AS why_on_list,
       n.last_call_result, n.last_call_on, n.promised_date
FROM v_reminder_list l
JOIN mail_log m ON m.gmail_thread_id = l.gmail_thread_id
LEFT JOIN vendor v ON v.vendor_id = m.vendor_id
LEFT JOIN v_not_responding_count n ON n.gmail_thread_id = l.gmail_thread_id
WHERE jobs_running()
  AND greatest(l.first_mail_at, coalesce(l.last_reminder_sent, l.first_mail_at)) + call_wait() <= now()
  AND coalesce(n.times_not_responding,0) < 3
  AND coalesce(n.promised_date, current_date) <= current_date;

-- "Not Responding" list: 3 or more times
CREATE VIEW v_not_responding AS
SELECT l.*, n.times_not_responding, n.last_call_on
FROM v_reminder_list l JOIN v_not_responding_count n USING (gmail_thread_id)
WHERE n.times_not_responding >= 3;

-- Items page tiles: vendors · mailed · replied per vendor tab
CREATE VIEW v_item_tiles AS
SELECT c.tab_name, coalesce(c.grp::text,'new') AS grp,
       count(DISTINCT l.vendor_id) AS vendors,
       count(DISTINCT m.vendor_id) AS mailed,
       count(DISTINCT m.vendor_id) FILTER (WHERE m.reply_status = 'Replied') AS replied,
       CASE WHEN count(l.vendor_id) = 0 THEN 'Empty – search pending' END AS note
FROM vendor_category c
LEFT JOIN vendor_listing l ON l.category_id = c.category_id
LEFT JOIN mail_log m ON m.vendor_id = l.vendor_id
WHERE c.excluded_of IS NULL
GROUP BY c.category_id, c.tab_name, c.grp, c.sort_order ORDER BY c.sort_order NULLS LAST, c.tab_name;

-- Compare page: per-piece rates, rank 1 = cheapest (green) ... last = costliest (red)
CREATE VIEW v_compare AS
SELECT q.name AS requirement, p.item, m.company, p.qty, p.rate_each,
       rank() OVER (PARTITION BY q.requirement_id, p.item ORDER BY p.rate_each) AS price_rank,
       count(*) OVER (PARTITION BY q.requirement_id, p.item) AS offers,
       r.delivery_period, r.payment_terms, r.representative
FROM rfq_item_price p
JOIN rfq_vendor r ON r.gmail_thread_id = p.gmail_thread_id
JOIN mail_log m  ON m.gmail_thread_id = p.gmail_thread_id
LEFT JOIN requirement q ON q.requirement_id = m.requirement_id;

-- Pending page header: "N things need you today"
CREATE VIEW v_pending_for_md AS
SELECT pending_id, title, ptype, subject_code, needs_md_input, md_decision, send_choice,
       CASE WHEN ptype = 'Vendor asked us – we must reply' THEN 'Answer'
            WHEN ptype = 'No reply from vendor – send reminder' THEN 'Approve'
            ELSE 'Decide' END AS main_button
FROM pending_item
WHERE status = 'Open' AND (md_decision IS NULL OR md_decision IN ('REDRAFT','REDRAFT WITH MD SUGGESTION'));

-- Messages the MD approved and is waiting to say "send" for
CREATE VIEW v_ready_to_send AS
SELECT o.*, p.send_choice FROM outbound_message o LEFT JOIN pending_item p USING (pending_id)
WHERE o.status = 'approved';

-- Vendor list with region label
CREATE VIEW v_vendor AS
SELECT v.*, region_of(v.state, v.country) AS region,
       array_agg(c.tab_name ORDER BY c.tab_name) AS tabs
FROM vendor v LEFT JOIN vendor_listing l USING (vendor_id) LEFT JOIN vendor_category c USING (category_id)
GROUP BY v.vendor_id;

-- Tracker auto columns: Gate Check, Delay Status, Days Delay, RAG
CREATE VIEW v_activity AS
SELECT a.*,
  CASE WHEN a.status = 'Completed' THEN 'Done'
       WHEN cardinality(a.depends_on) = 0 THEN 'No dependency'
       WHEN EXISTS (SELECT 1 FROM activity d WHERE d.subject_code = a.subject_code
                     AND d.activity_id = ANY(a.depends_on) AND d.status <> 'Completed')
         THEN 'Waiting on ' || array_to_string(a.depends_on, ', ')
       ELSE 'Dependencies done' END AS gate_check,
  CASE WHEN a.planned_finish IS NULL THEN 'No plan date'
       WHEN a.status = 'Completed' AND a.actual_finish > a.planned_finish THEN 'Finished late'
       WHEN a.status = 'Completed' THEN 'On time'
       WHEN current_date > a.planned_finish THEN 'Overdue'
       ELSE 'On track' END AS delay_status,
  CASE WHEN a.planned_finish IS NULL THEN 0
       ELSE greatest(0, coalesce(a.actual_finish, current_date) - a.planned_finish) END AS days_delay,
  (CASE WHEN a.status = 'Completed' THEN 'Grey'
        WHEN a.status = 'Blocked' OR (a.planned_finish IS NOT NULL AND current_date - a.planned_finish > 7) THEN 'Red'
        WHEN a.planned_finish IS NULL OR a.responsible IS NULL OR current_date > a.planned_finish THEN 'Amber'
        ELSE 'Green' END)::rag_t AS rag
FROM activity a;

-- "Gate Summary"
CREATE VIEW v_gate_summary AS
SELECT g.subject_code, g.gate_code, g.gate_name,
  count(a.activity_id) AS total,
  count(*) FILTER (WHERE a.status = 'Completed')   AS completed,
  count(*) FILTER (WHERE a.status = 'In Progress') AS in_progress,
  count(*) FILTER (WHERE a.status = 'Blocked')     AS blocked,
  count(*) FILTER (WHERE a.status = 'Not Started') AS not_started,
  count(*) FILTER (WHERE a.delay_status = 'Overdue') AS overdue,
  count(*) FILTER (WHERE a.rag = 'Red')            AS red,
  count(*) FILTER (WHERE a.activity_id IS NOT NULL AND a.responsible IS NULL) AS owner_unassigned,
  round(100.0 * count(*) FILTER (WHERE a.status = 'Completed') / nullif(count(a.activity_id),0)) AS pct_complete,
  CASE WHEN count(a.activity_id) > 0 AND count(*) FILTER (WHERE a.status <> 'Completed') = 0 THEN 'Closed'
       WHEN count(*) FILTER (WHERE a.delay_status = 'Overdue') > 0 THEN 'Has overdue items'
       ELSE 'Open' END AS gate_status
FROM gate g LEFT JOIN v_activity a ON a.subject_code = g.subject_code AND a.gate_code = g.gate_code
GROUP BY g.subject_code, g.gate_code, g.gate_name;

-- Questions still open before a meeting (used by the calendar job bNIqSjHjvj5ftxBp)
CREATE VIEW v_open_for_meeting AS
SELECT subject_code, 'Q' || q_id AS ref, question AS text FROM question_answer WHERE answer IS NULL
UNION ALL
SELECT subject_code, activity_id, coalesce(blocker, next_action) FROM v_activity
WHERE status <> 'Completed' AND (rag IN ('Red','Amber') OR blocker IS NOT NULL);

-- Land filling: cost vs budget per activity, and vehicles in the last 7 days
CREATE VIEW v_lf_cost_vs_budget AS
SELECT i.activity_id, i.item, i.estimated_amount AS budget,
       coalesce(sum(d.amount),0) AS spent,
       coalesce(sum(d.amount),0) - i.estimated_amount AS over_under
FROM item_required i
LEFT JOIN lf_daily_entry d ON d.activity_id = i.activity_id
WHERE i.subject_code = 'LANDFILL'
GROUP BY i.activity_id, i.item, i.estimated_amount;

CREATE VIEW v_lf_vehicles_7d AS
SELECT entry_date, material, count(*) AS vehicles, sum(quantity) AS qty, min(unit) AS unit
FROM lf_daily_entry WHERE entry_date > current_date - 7
GROUP BY entry_date, material ORDER BY entry_date DESC;

-- Boundary wall: length by action
CREATE VIEW v_wall_summary AS
SELECT coalesce(sum(length_m),0) AS surveyed_m,
       coalesce(sum(length_m) FILTER (WHERE action='Keep as is'),0) AS keep_m,
       coalesce(sum(length_m) FILTER (WHERE action='Repair'),0) AS repair_m,
       coalesce(sum(length_m) FILTER (WHERE action='Demolish & rebuild'),0) AS rebuild_m,
       coalesce(sum(length_m) FILTER (WHERE action IN ('New wall','Demolish & rebuild')),0) AS new_wall_m
FROM wall_segment;

-- Cages: overdue days and handover state
CREATE VIEW v_cage_work AS
SELECT w.*, CASE WHEN w.status <> 'Done' AND w.target_date < current_date
                 THEN current_date - w.target_date ELSE 0 END AS days_overdue
FROM cage_work w;

CREATE VIEW v_cage_status AS
SELECT c.cage_id, c.holder, c.handed_over_on, c.planned_handover,
       count(w.*) AS stages, count(*) FILTER (WHERE w.status='Done') AS stages_done,
       (array_agg(w.stage ORDER BY w.sr_no) FILTER (WHERE w.status <> 'Done'))[1] AS current_stage,
       CASE WHEN c.handed_over_on IS NOT NULL THEN 'Handed over'
            WHEN count(*) FILTER (WHERE w.status <> 'Done') = 0 AND count(w.*) > 0 THEN 'Ready for handover'
            ELSE 'In progress' END AS state
FROM cage c LEFT JOIN cage_work w USING (cage_id)
GROUP BY c.cage_id;

-- =====================================================================
-- 7. SEED DATA (masters and rules already decided by the MD)
-- =====================================================================
INSERT INTO plant_site VALUES
 ('KGP','Kharagpur'), ('POLYPARK','Dhulagarh – Polypark (Kanduah)'), ('GMD','GMD'), ('OTHER','Other');

INSERT INTO subject VALUES
 ('PURCHASE','Capital goods purchase','1P3jGiGkRa4I_MLQy1l4OEd8cq5tOSa3tdZywUzscdD0','https://claude.ai/artifact/2NPLh3aU8zcrHvAKQrcGWC'),
 ('CALLS','Vendor call list','174Ba3ki1kPju6G8zBIA8-RZ122hPlJAaRmjjsZFPN2I','https://claude.ai/artifact/AB7nFeXtb11ZDdi24wXWbx'),
 ('EXPANSION','Kharagpur Expansion – Capacity Enhancement','1Z4slaGeYNXHO0glHS5lZZvkIzJuZLKemWgB5myIfvPo',NULL),
 ('LAYOUT','Shed A, B, C machine layout','1fH7tO6RNUlNsraVkMd5z3sPUEh-LzeY8e6n9QQYLDN8','https://claude.ai/artifact/9ykg7KudHf9dzXTdsmk2dA'),
 ('CRANES','Cranes (CCV building)',NULL,NULL),
 ('EXTRUDER','CCV line extruder assembly','1RJXMlI7NsO7Out5jFXDyEMMPJdDrGHeXm0ETG6DIkPI','https://claude.ai/artifact/HZwiZ46t1jvV5Ais9351MF'),
 ('LINTU','Lintu (lean-to) shed beside Shed-D','1Z4slaGeYNXHO0glHS5lZZvkIzJuZLKemWgB5myIfvPo','https://claude.ai/artifact/GgZfbLx6c2b3rnGckREamx'),
 ('LANDFILL','Land filling, barricading of filled area, boundary wall','1U_iSHSeLGB8F7cBdZ1k80p_9jenkPCBv91ea55My64o','https://claude.ai/artifact/JhhuH9TbJotZYxfRhZxjnV'),
 ('CAGES','Drum storage cages A, B, C, M','1gdGL6EyRxwMEH_vsffEFro1eByzE4yZP82EWYyXzI34','https://claude.ai/artifact/KugnB8Dg6WozMzCJSVE82k'),
 ('POWER','Power',NULL,NULL);

INSERT INTO person(name, role, app_role) VALUES
 ('Deepak Goel','MD – all decisions and approvals','md'),
 ('Akshat Goel','Director','viewer'), ('Devesh Goel','Director','viewer'),
 ('Avirup Bhattacharjee','Purchase / vendor contact','purchase'),
 ('Praveen','CCV line layout, utilities','site'), ('Sanjay','Manpower, meeting scripts','site'),
 ('Gautam Das','Civil / shed coordination','site'), ('Mohit','Site execution, cage tracker','site'),
 ('Meghdut','Power','site'), ('Sumit','Screw barrel assembly (Polypark)','site'),
 ('Nikhilesh','Screw barrel order papers','purchase');

INSERT INTO vendor_category(tab_name, grp, is_service, sort_order) VALUES
 ('Cable Machinery','cable',false,1), ('Spoolers – DIN 500','cable',false,2),
 ('Drum Twisters','cable',false,3), ('Cable Stranding Machines','cable',false,4),
 ('Cable Taping Machines','cable',false,5), ('Cable Spark and Diameter Testers','cable',false,6),
 ('Geared Motors','parts',false,10), ('Extruder Screw Barrels','parts',false,11), ('Extruder Barrel Heaters','parts',false,12),
 ('EOT Cranes','plant',false,20), ('PEB Shed Vendors – Lean-to','plant',false,21),
 ('Precast Boundary Wall Vendors','plant',false,22), ('Civil Contractors – Kharagpur','plant',false,23),
 ('Ready Drain Vendors','plant',false,24),
 ('Electrical Construction Contractors','svc',true,30), ('Extruder Repair Vendors','svc',true,31),
 ('Trade Fairs','ref',false,40);
INSERT INTO vendor_category(tab_name, excluded_of)
 SELECT 'Cable Machinery – Excluded', category_id FROM vendor_category WHERE tab_name='Cable Machinery'
 UNION ALL SELECT 'Geared Motors – Excluded', category_id FROM vendor_category WHERE tab_name='Geared Motors';

INSERT INTO requirement(name, mail_type, category_id, subject_code, plant_site, quotes_due, on_hold)
SELECT r.name, r.mail_type, c.category_id, r.subj, r.site, r.due::date, r.hold FROM (VALUES
 ('Geared Motor 25 HP','RFQ – Geared Motor 25 HP','Geared Motors','PURCHASE',NULL,NULL,true),
 ('Spooler DIN 500','RFQ – Spooler DIN 500','Spoolers – DIN 500','PURCHASE',NULL,NULL,false),
 ('Caterpillar + Portal','RFQ – Caterpillar + Portal','Cable Machinery','PURCHASE',NULL,NULL,false),
 ('China cable machinery','RFQ – China Cable Machinery','Cable Machinery','PURCHASE',NULL,NULL,false),
 ('EOT Cranes (CCV building)','RFQ – EOT Cranes','EOT Cranes','CRANES','KGP',NULL,false),
 ('Precast boundary wall','RFQ – Precast Boundary Wall','Precast Boundary Wall Vendors','LANDFILL','KGP','2026-12-23',false),
 ('Lintu PEB shed (lean-to)','RFQ – PEB Shed (lean-to)','PEB Shed Vendors – Lean-to','LINTU','KGP','2026-12-26',false)
) r(name,mail_type,tab,subj,site,due,hold) JOIN vendor_category c ON c.tab_name = r.tab;

INSERT INTO md_standard_answer VALUES
 ('Caterpillar / portal line size','Usable on any extruder line from 120 mm to 150 mm.'),
 ('Spooler wire and strip size','Wire dia 1.4–4 mm; strip 4 mm wide, 0.8–1.4 mm thick.');

SET app.role = 'md';
INSERT INTO control VALUES
 ('call_list_switch','Running', now(), 'Deepak Goel (initial setup)'),
 ('call_wait_rule','3 hours until 15-Dec-2026, then 2 days', now(), 'Deepak Goel'),
 ('whatsapp_live','No – waits for Business API number and MD go', now(), 'Deepak Goel');
RESET app.role;

INSERT INTO cage(cage_id, holder, handed_over_on, planned_handover) VALUES
 ('A',NULL,'2026-12-01',NULL), ('M',NULL,'2026-12-10',NULL), ('C',NULL,NULL,'2026-12-14'), ('B',NULL,NULL,'2026-12-18');

INSERT INTO sheet_map VALUES
 ('1P3jGiGkRa4I_MLQy1l4OEd8cq5tOSa3tdZywUzscdD0','<every vendor tab>','vendor + vendor_listing (+ attrs)','one row per company per tab'),
 ('1P3jGiGkRa4I_MLQy1l4OEd8cq5tOSa3tdZywUzscdD0','Extruder Service Engineers','service_engineer',NULL),
 ('1P3jGiGkRa4I_MLQy1l4OEd8cq5tOSa3tdZywUzscdD0','Mail Log','mail_log','written by n8n only'),
 ('1P3jGiGkRa4I_MLQy1l4OEd8cq5tOSa3tdZywUzscdD0','App – RFQ Vendors','rfq_vendor + rfq_item_price','col M split into rows'),
 ('1P3jGiGkRa4I_MLQy1l4OEd8cq5tOSa3tdZywUzscdD0','App – Quotations','quotation',NULL),
 ('1P3jGiGkRa4I_MLQy1l4OEd8cq5tOSa3tdZywUzscdD0','App – Vendor Contacts','vendor_signature',NULL),
 ('1P3jGiGkRa4I_MLQy1l4OEd8cq5tOSa3tdZywUzscdD0','App – Pending Items','pending_item',NULL),
 ('1P3jGiGkRa4I_MLQy1l4OEd8cq5tOSa3tdZywUzscdD0','App – MD Checklist','md_checklist',NULL),
 ('1P3jGiGkRa4I_MLQy1l4OEd8cq5tOSa3tdZywUzscdD0','App – Change Log','change_log','trigger'),
 ('1P3jGiGkRa4I_MLQy1l4OEd8cq5tOSa3tdZywUzscdD0','App – Reminder List','v_reminder_list','view (was a FILTER formula)'),
 ('1P3jGiGkRa4I_MLQy1l4OEd8cq5tOSa3tdZywUzscdD0','App – Requirement Site','requirement.plant_site',NULL),
 ('1P3jGiGkRa4I_MLQy1l4OEd8cq5tOSa3tdZywUzscdD0','App – Call Log','call_log',NULL),
 ('1P3jGiGkRa4I_MLQy1l4OEd8cq5tOSa3tdZywUzscdD0','App – Alerts','alert',NULL),
 ('1P3jGiGkRa4I_MLQy1l4OEd8cq5tOSa3tdZywUzscdD0','Call List – Avirup / Email Found – Batch 2 / No Email – 72','(retired)','old working tabs'),
 ('174Ba3ki1kPju6G8zBIA8-RZ122hPlJAaRmjjsZFPN2I','Calls Due','v_calls_due','view'),
 ('174Ba3ki1kPju6G8zBIA8-RZ122hPlJAaRmjjsZFPN2I','Not Responding','v_not_responding','view'),
 ('174Ba3ki1kPju6G8zBIA8-RZ122hPlJAaRmjjsZFPN2I','Call Log','call_log',NULL),
 ('174Ba3ki1kPju6G8zBIA8-RZ122hPlJAaRmjjsZFPN2I','Control','control','MD only'),
 ('1Z4slaGeYNXHO0glHS5lZZvkIzJuZLKemWgB5myIfvPo','Gate Master / Tracker / Gate Summary','gate / activity / v_gate_summary','subject EXPANSION (+ LINTU rows G3-01, G3-02, G4-02)'),
 ('1Z4slaGeYNXHO0glHS5lZZvkIzJuZLKemWgB5myIfvPo','Items Required / Questions & Answers / Meeting Updates','item_required / question_answer / meeting_update',NULL),
 ('1Z4slaGeYNXHO0glHS5lZZvkIzJuZLKemWgB5myIfvPo','Responsible Person Master / Vendor / Agency Master','person / vendor',NULL),
 ('1Z4slaGeYNXHO0glHS5lZZvkIzJuZLKemWgB5myIfvPo','Urgent Messages','outbound_message (channel whatsapp)','old click-to-send list, superseded'),
 ('1Z4slaGeYNXHO0glHS5lZZvkIzJuZLKemWgB5myIfvPo','Machine Load','(keep as sheet for now)','power load study G3-03'),
 ('1RJXMlI7NsO7Out5jFXDyEMMPJdDrGHeXm0ETG6DIkPI','Gate Master / Tracker / Items Required / Discussion Notes','gate / activity / item_required / discussion_note','subject EXTRUDER'),
 ('1RJXMlI7NsO7Out5jFXDyEMMPJdDrGHeXm0ETG6DIkPI','Screw Barrel Vendors / Heater Vendors','vendor + vendor_listing',NULL),
 ('1U_iSHSeLGB8F7cBdZ1k80p_9jenkPCBv91ea55My64o','Activities / Requirements / Daily Entries / Meeting Updates','activity / item_required / lf_daily_entry / meeting_update','subject LANDFILL'),
 ('1U_iSHSeLGB8F7cBdZ1k80p_9jenkPCBv91ea55My64o','LAND FILLING RATE (trailing spaces in name)','vendor_listing.attrs + quotation notes','vendor rates and PO status'),
 ('1U_iSHSeLGB8F7cBdZ1k80p_9jenkPCBv91ea55My64o','GSB ENTRY','(do not import)','duplicates GSB rows of Daily Entries'),
 ('1NgEAbIgtXvXDNQ4e_A6eegPMLV5Ryb3gT8ZscOz8FoQ','Segment Survey / Quotations / Summary','wall_segment / wall_quotation / v_wall_summary',NULL),
 ('1gdGL6EyRxwMEH_vsffEFro1eByzE4yZP82EWYyXzI34','Cage Work / Stage Master / Status Master / Meeting Updates','cage_work / cage_stage_t / cage_status_t / meeting_update','subject CAGES');

-- =====================================================================
-- 8. ROLES (who may do what)  – create logins yourself, never store passwords here
-- =====================================================================
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='khg_md')       THEN CREATE ROLE khg_md NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='khg_purchase') THEN CREATE ROLE khg_purchase NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='khg_site')     THEN CREATE ROLE khg_site NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='khg_n8n')      THEN CREATE ROLE khg_n8n NOLOGIN; END IF;
END $$;
GRANT USAGE ON SCHEMA khg TO khg_md, khg_purchase, khg_site, khg_n8n;
GRANT ALL ON ALL TABLES IN SCHEMA khg TO khg_md;
GRANT SELECT ON ALL TABLES IN SCHEMA khg TO khg_purchase, khg_site, khg_n8n;
GRANT INSERT, UPDATE ON vendor, vendor_listing, rfq_vendor, rfq_item_price, call_log, pending_item TO khg_purchase;
GRANT INSERT, UPDATE ON activity, item_required, lf_daily_entry, cage_work, wall_segment, meeting_update, question_answer TO khg_site;
GRANT INSERT, UPDATE ON mail_log, quotation, vendor_signature, alert, outbound_message, meeting_update TO khg_n8n;
REVOKE UPDATE (md_decision, send_choice, md_suggestion) ON pending_item FROM khg_purchase;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA khg TO khg_md, khg_purchase, khg_site, khg_n8n;
SQL

echo "Done. Schema 'khg' built."
psql "$DATABASE_URL" -q -t -c "SELECT 'tables: '||count(*) FROM information_schema.tables WHERE table_schema='khg' AND table_type='BASE TABLE'" \
                         -c "SELECT 'views:  '||count(*) FROM information_schema.views  WHERE table_schema='khg'"
cat <<'NEXT'

Next steps
  1. Import each sheet tab: File > Download > CSV in Google Sheets, then for example
       psql "$DATABASE_URL" -c "\copy khg.mail_log(sent_at,company,sent_to,mail_type,sent_from,status,gmail_thread_id,reply_status) FROM 'Mail Log.csv' CSV HEADER"
     (khg.sheet_map lists which tab goes to which table.)
  2. Point the n8n workflows at these tables instead of the sheets (same payloads).
  3. In every web request set:  SET app.user = '<name>';  SET app.role = 'md' | 'purchase' | 'site';
NEXT
