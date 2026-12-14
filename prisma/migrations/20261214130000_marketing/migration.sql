-- Marketing module, phase 1 (MD mail 14-Dec-26, docs/marketing/03-Developer-Guide.md §3, §4): what happens before an
-- enquiry. Lists are String + CHECK (no enums). No foreign keys into other migrations' tables: performance_certificates
-- and "SupplyHistory" are replaced whole by their sync, so rows here point at them by value. Every change is written
-- to audit_log (R8). Rules (§3.16) are the settings row 'marketing_rules', not a table of their own.

-- TND-2026-0001. shortcut: one running number, not restarted each year; restart the sequence in January if wanted.
CREATE SEQUENCE "mkt_tender_ref_seq";

-- §3.1 Tender, with its extraction (§3.2, as the AI agent gives it) and its one submission and result (§3.10).
CREATE TABLE "mkt_tender" (
  "id"                   BIGSERIAL PRIMARY KEY,
  "tender_ref"           TEXT NOT NULL UNIQUE DEFAULT ('TND-' || to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY') || '-' || lpad(nextval('mkt_tender_ref_seq')::text, 4, '0')),
  "source"               TEXT NOT NULL CHECK ("source" IN ('TenderTiger','GeM','IREPS','Project','Export','Private')),
  "source_id"            TEXT,
  "nit_no"               TEXT,
  "client_name"          TEXT,
  "client_id"            TEXT,
  "company"              TEXT,
  "tender_type"          TEXT,
  "work_description"     TEXT,
  "product_group"        TEXT CHECK ("product_group" IN ('LT cable','HT cable','AB cable','Covered conductor','Bare conductor (ACSR/AAAC/AL59)','HTLS','EPC','Other')),
  "quantity"             NUMERIC,
  "unit"                 TEXT CHECK ("unit" IN ('m','km','MT','lot')),
  "country"              TEXT NOT NULL DEFAULT 'India',
  "funding"              TEXT,
  "export_fit"           TEXT CHECK ("export_fit" IN ('High','Medium','Low','Check')),
  "last_submission_date" DATE,
  "opening_date"         DATE,
  "tender_fee"           NUMERIC,
  "emd_amount"           NUMERIC,
  "estimated_cost"       NUMERIC,
  "currency"             TEXT NOT NULL DEFAULT 'INR',
  "bid_validity_days"    INTEGER,
  "contract_period_days" INTEGER,
  "price_type"           TEXT CHECK ("price_type" IN ('Firm','Variable (PV)')),
  "document_link"        TEXT,
  "costing_attached"     BOOLEAN,
  "stage"                TEXT NOT NULL DEFAULT 'New' CHECK ("stage" IN ('New','Under review','QR checked','Bid proposed','Bid approved','No bid','Dropped','Costing','Submitted','Price opened','L1','Not L1','Order received','Contract','Cancelled','Bid validity expired')),
  "fit_result"           TEXT NOT NULL DEFAULT 'Not checked' CHECK ("fit_result" IN ('Fit','Gap','Not fit','Not checked')),
  "owner"                TEXT,
  "extraction"           JSONB, -- { emd_payment_mode, documents_required[], special_conditions, raw_summary, extracted_at, extractor_version }
  "submitted_on"         DATE,
  "emd_mode"             TEXT CHECK ("emd_mode" IN ('DD','BG','Online','Exempt-MSE','Other')),
  "emd_ref"              TEXT,
  "submission_mail_id"   TEXT,
  "snapshot"             JSONB, -- R4: the row as it was when the bid was submitted; never written again
  "result"               TEXT NOT NULL DEFAULT 'Awaiting' CHECK ("result" IN ('L1','L2','L3+','Lost','Cancelled','Awaiting')),
  "result_date"          DATE,
  "our_price"            NUMERIC,
  "l1_price"             NUMERIC,
  "order_received"       BOOLEAN NOT NULL DEFAULT false,
  "docket_no"            TEXT, -- §9: the enquiry made from this tender
  "contract_ref"         TEXT, -- §9: the sales contract it became
  "created_by"           TEXT,
  "created_at"           TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_by"           TEXT,
  "updated_at"           TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- §7: the sync is idempotent on source + source_id (tenders typed here have no source_id).
CREATE UNIQUE INDEX "mkt_tender_source_key" ON "mkt_tender" ("source", "source_id") WHERE "source_id" IS NOT NULL;
CREATE INDEX "mkt_tender_last_date_idx" ON "mkt_tender" ("last_submission_date");
CREATE INDEX "mkt_tender_stage_idx" ON "mkt_tender" ("stage");

-- §3.8 Bid / No bid proposal and its approval (R9: decided one at a time).
CREATE TABLE "mkt_bid_decision" (
  "id"          BIGSERIAL PRIMARY KEY,
  "tender_id"   BIGINT NOT NULL REFERENCES "mkt_tender" ("id") ON DELETE CASCADE,
  "proposal"    TEXT NOT NULL CHECK ("proposal" IN ('Bid','No bid')),
  "reason"      TEXT NOT NULL,
  "proposed_by" TEXT NOT NULL,
  "proposed_on" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "decision"    TEXT CHECK ("decision" IN ('Approved','Rejected','Hold')),
  "decided_by"  TEXT,
  "decided_on"  TIMESTAMPTZ,
  "note"        TEXT
);
CREATE INDEX "mkt_bid_decision_tender_idx" ON "mkt_bid_decision" ("tender_id");

-- §3.5: verification of a performance certificate (performance_certificates.id). R7: Verified only with who, when and how.
CREATE TABLE "mkt_cert_verification" (
  "certificate_id"      TEXT PRIMARY KEY,
  "issuer_name"         TEXT,
  "issuer_designation"  TEXT,
  "received_via"        TEXT CHECK ("received_via" IN ('Email','Courier','Hand','Portal')),
  "source_mail_id"      TEXT,
  "verification_status" TEXT NOT NULL DEFAULT 'Received' CHECK ("verification_status" IN ('Received','Verification sent','Verified','Rejected')),
  "verified_by"         TEXT,
  "verified_on"         DATE,
  "verification_method" TEXT,
  "updated_by"          TEXT,
  "updated_at"          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "mkt_cert_verified_needs_proof" CHECK ("verification_status" <> 'Verified' OR ("verified_by" IS NOT NULL AND "verified_on" IS NOT NULL AND "verification_method" IS NOT NULL))
);

-- Certificates attached to a bid (R7: only Verified ones; checked on attach, lib/marketing/write.ts).
CREATE TABLE "mkt_tender_cert" (
  "tender_id"      BIGINT NOT NULL REFERENCES "mkt_tender" ("id") ON DELETE CASCADE,
  "certificate_id" TEXT NOT NULL,
  "attached_by"    TEXT,
  "attached_at"    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("tender_id", "certificate_id")
);

-- §3.6 Collection drive: one request per past supply = customer + PO (party ref no.) + item schedule of "SupplyHistory".
CREATE TABLE "mkt_cert_request" (
  "id"               BIGSERIAL PRIMARY KEY,
  "party_name"       TEXT NOT NULL,
  "party_ref_no"     TEXT NOT NULL DEFAULT '',
  "item_schedule"    TEXT NOT NULL DEFAULT '',
  "customer_contact" TEXT,
  "requested_on"     DATE,
  "request_mail_id"  TEXT,
  "reminder_count"   INTEGER NOT NULL DEFAULT 0,
  "last_reminder_on" DATE,
  "status"           TEXT NOT NULL DEFAULT 'To request' CHECK ("status" IN ('To request','Requested','Reminder sent','Received','Refused','Not reachable')),
  "owner"            TEXT,
  "created_by"       TEXT,
  "created_at"       TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_by"       TEXT,
  "updated_at"       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE ("party_name", "party_ref_no", "item_schedule")
);

-- §3.14 Export repeat buyers (watchlist).
CREATE TABLE "mkt_export_buyer" (
  "id"                 BIGSERIAL PRIMARY KEY,
  "country"            TEXT NOT NULL,
  "utility"            TEXT NOT NULL,
  "last_purchase"      TEXT,
  "last_tender_status" TEXT,
  "note"               TEXT,
  "link"               TEXT,
  "register_status"    TEXT,
  "created_by"         TEXT,
  "created_at"         TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_by"         TEXT,
  "updated_at"         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- §3.15 Management Action Tracker.
CREATE TABLE "mkt_action" (
  "id"              BIGSERIAL PRIMARY KEY,
  "area"            TEXT NOT NULL CHECK ("area" IN ('BG','EMD','Tender review','Registration','Tender search','Post participation','Costing','Private enquiry','AI development')),
  "action"          TEXT NOT NULL,
  "owner"           TEXT,
  "amount_or_count" TEXT,
  "age_trigger"     TEXT,
  "next_action"     TEXT,
  "due_date"        DATE,
  "status"          TEXT NOT NULL DEFAULT 'Pending' CHECK ("status" IN ('Pending','In progress','Completed','On hold')),
  "management_note" TEXT,
  "created_by"      TEXT,
  "created_at"      TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_by"      TEXT,
  "updated_at"      TIMESTAMPTZ NOT NULL DEFAULT now()
);
