-- Marketing module, phase 2 (MD mail 14-Dec-26, docs/marketing/03-Developer-Guide.md §3.3, §3.4, §3.7, §3.11, §5.2-5.4):
-- QR lines and fit, the Credentials Master's own tables, the QR report snapshot, the 10-tender trial, viability reviews.
-- Past supplies ("SupplyHistory", ERP sale bills) and type tests (the Type Test ledger sheet) are already in the app and
-- are read from there (R2), not copied into new tables.

-- §3.3 one row per QR line of a tender. `item_match`: the text an item schedule / item name must contain for a past
-- supply or type test to count for this line (the guide's product_group has no map to ERP items yet: open point 1).
CREATE TABLE "mkt_qr_line" (
  "id"                   BIGSERIAL PRIMARY KEY,
  "tender_id"            BIGINT NOT NULL REFERENCES "mkt_tender" ("id") ON DELETE CASCADE,
  "qr_type"              TEXT NOT NULL CHECK ("qr_type" IN ('Technical','Financial')),
  "category"             TEXT NOT NULL CHECK ("category" IN ('Supply experience','Single order value','Type test','Turnover','Net worth','Manufacturing capacity','Certificate (ISO/BIS)','Other')),
  "product_group"        TEXT CHECK ("product_group" IN ('LT cable','HT cable','AB cable','Covered conductor','Bare conductor (ACSR/AAAC/AL59)','HTLS','EPC','Other')),
  "item_match"           TEXT,
  "requirement_text"     TEXT NOT NULL,
  "min_value"            NUMERIC,
  "value_unit"           TEXT,
  "period_years"         INTEGER,
  "proof_required"       TEXT,
  "certificate_required" BOOLEAN NOT NULL DEFAULT false, -- §5.2: the QR demands a performance certificate
  "mandatory"            BOOLEAN NOT NULL DEFAULT true,  -- §5.3: a Not met mandatory line makes the tender Not fit
  "match_status"         TEXT NOT NULL DEFAULT 'Unchecked' CHECK ("match_status" IN ('Met','Partly','Not met','Unchecked')),
  "matched_evidence"     JSONB,
  "gap_note"             TEXT,
  "created_by"           TEXT,
  "created_at"           TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_by"           TEXT,
  "updated_at"           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX "mkt_qr_line_tender_idx" ON "mkt_qr_line" ("tender_id");

-- §3.4 FinancialYear.
CREATE TABLE "mkt_financial_year" (
  "id"         BIGSERIAL PRIMARY KEY,
  "fy"         TEXT NOT NULL UNIQUE CHECK ("fy" ~ '^\d{4}-\d{2}$'), -- 2025-26
  "turnover"   NUMERIC,
  "net_worth"  NUMERIC,
  "audited"    BOOLEAN NOT NULL DEFAULT false,
  "file"       TEXT,
  "created_by" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_by" TEXT,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- §3.4 CompanyCertificate (ISO, BIS licence …) with validity.
CREATE TABLE "mkt_company_certificate" (
  "id"          BIGSERIAL PRIMARY KEY,
  "name"        TEXT NOT NULL,
  "cert_no"     TEXT,
  "products"    TEXT,
  "valid_from"  DATE,
  "valid_until" DATE,
  "file"        TEXT,
  "created_by"  TEXT,
  "created_at"  TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_by"  TEXT,
  "updated_at"  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- R4: an issued QR report. `snapshot` = the lines, fit and missing documents as issued; never changed afterwards.
CREATE TABLE "mkt_qr_report" (
  "id"         BIGSERIAL PRIMARY KEY,
  "tender_id"  BIGINT NOT NULL REFERENCES "mkt_tender" ("id") ON DELETE CASCADE,
  "fit_result" TEXT NOT NULL,
  "snapshot"   JSONB NOT NULL,
  "issued_by"  TEXT NOT NULL,
  "issued_at"  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX "mkt_qr_report_tender_idx" ON "mkt_qr_report" ("tender_id");

-- §3.7 the trial of Puja's QR route: one entry per tender, numbered 1..qr_trial_size, then locked (lib/marketing/write.ts).
CREATE TABLE "mkt_qr_trial" (
  "id"                      BIGSERIAL PRIMARY KEY,
  "tender_id"               BIGINT NOT NULL UNIQUE REFERENCES "mkt_tender" ("id") ON DELETE CASCADE,
  "trial_no"                INTEGER NOT NULL UNIQUE CHECK ("trial_no" >= 1),
  "time_taken_hours"        NUMERIC,
  "gaps_found"              TEXT,
  "report_accepted_by_team" BOOLEAN NOT NULL DEFAULT false,
  "client_query_on_qr"      BOOLEAN NOT NULL DEFAULT false,
  "remarks"                 TEXT,
  "reviewed_by"             TEXT,
  "created_by"              TEXT,
  "created_at"              TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_by"              TEXT,
  "updated_at"              TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- §3.11 post-participation assessment: firm and variable price separately, with the reason.
CREATE TABLE "mkt_viability" (
  "id"          BIGSERIAL PRIMARY KEY,
  "tender_id"   BIGINT NOT NULL REFERENCES "mkt_tender" ("id") ON DELETE CASCADE,
  "price_type"  TEXT NOT NULL CHECK ("price_type" IN ('Firm','Variable (PV)')),
  "viable"      TEXT NOT NULL CHECK ("viable" IN ('Viable','Not viable')),
  "reason"      TEXT NOT NULL,
  "reviewed_by" TEXT,
  "reviewed_on" DATE,
  "created_by"  TEXT,
  "created_at"  TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_by"  TEXT,
  "updated_at"  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE ("tender_id", "price_type")
);
