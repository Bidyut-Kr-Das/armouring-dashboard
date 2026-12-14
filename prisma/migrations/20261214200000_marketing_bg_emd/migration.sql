-- Marketing module, phase 3 (MD mail 14-Dec-26, docs/marketing/03-Developer-Guide.md §3.9, §3.12, §3.13, §5.5-5.7):
-- BG and EMD registers, vendor registrations, costing checks. The hand-over fields (docket_no, contract_ref) are already
-- on mkt_tender (migration 20261214130000_marketing). No blocked-price master: the pack does not give the four prices
-- or their columns (§5.8), so a hit is noted by hand on the costing check.
-- shortcut: no blocked-price master and no stop on private-enquiry quotations, build both when the master sheet is given.

-- §3.12 BG. tender_id is empty for a BG of a tender or contract that is not in mkt_tender (older years).
CREATE TABLE "mkt_bg" (
  "id"                 BIGSERIAL PRIMARY KEY,
  "bg_no"              TEXT NOT NULL,
  "bank"               TEXT,
  "amount"             NUMERIC,
  "beneficiary"        TEXT,
  "purpose"            TEXT CHECK ("purpose" IN ('Project','Manufacturing','Bid')),
  "tender_id"          BIGINT REFERENCES "mkt_tender" ("id") ON DELETE SET NULL,
  "contract_ref"       TEXT,
  "issue_date"         DATE,
  "expiry_date"        DATE,
  "hard_copy_received" BOOLEAN NOT NULL DEFAULT false,
  "refund_applied_on"  DATE,
  "released_on"        DATE,
  "owner"              TEXT,
  "status"             TEXT,
  "created_by"         TEXT,
  "created_at"         TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_by"         TEXT,
  "updated_at"         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX "mkt_bg_expiry_idx" ON "mkt_bg" ("expiry_date");

-- §3.12 EMD. `beneficiary`: who holds the money, for an EMD whose tender is not in mkt_tender.
CREATE TABLE "mkt_emd" (
  "id"                 BIGSERIAL PRIMARY KEY,
  "tender_id"          BIGINT REFERENCES "mkt_tender" ("id") ON DELETE SET NULL,
  "beneficiary"        TEXT,
  "mode"               TEXT CHECK ("mode" IN ('DD','BG','Online','Exempt-MSE','Other')),
  "amount"             NUMERIC,
  "paid_on"            DATE,
  "refund_due_on"      DATE,
  "refunded_on"        DATE,
  "written_off_in_erp" BOOLEAN NOT NULL DEFAULT false,
  "recovery_status"    TEXT,
  "owner"              TEXT,
  "created_by"         TEXT,
  "created_at"         TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_by"         TEXT,
  "updated_at"         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- §3.13 Registration / enlistment / empanelment / renewal with validity.
CREATE TABLE "mkt_registration" (
  "id"                BIGSERIAL PRIMARY KEY,
  "utility_name"      TEXT NOT NULL,
  "registration_type" TEXT CHECK ("registration_type" IN ('Vendor','Enlistment','Empanelment','Renewal')),
  "products"          TEXT,
  "reg_no"            TEXT,
  "valid_from"        DATE,
  "valid_until"       DATE,
  "renewal_owner"     TEXT,
  "file"              TEXT,
  "created_by"        TEXT,
  "created_at"        TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_by"        TEXT,
  "updated_at"        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- §3.9 Costing check: one per tender. The variance flag (§5.7) is worked out on reading, from the rule of that day.
CREATE TABLE "mkt_costing_check" (
  "id"                       BIGSERIAL PRIMARY KEY,
  "tender_id"                BIGINT NOT NULL UNIQUE REFERENCES "mkt_tender" ("id") ON DELETE CASCADE,
  "drum_cost_quoted"         NUMERIC,
  "drum_cost_standard"       NUMERIC,
  "inspection_cost_quoted"   NUMERIC,
  "inspection_cost_standard" NUMERIC,
  "blocked_price_hit"        BOOLEAN NOT NULL DEFAULT false,
  "blocked_items"            TEXT,
  "created_by"               TEXT,
  "created_at"               TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_by"               TEXT,
  "updated_at"               TIMESTAMPTZ NOT NULL DEFAULT now()
);
