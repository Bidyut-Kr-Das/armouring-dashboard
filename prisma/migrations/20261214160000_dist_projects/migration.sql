-- Distribution Projects module (MD mail 14-Dec-26; docs/distribution-projects/03-Developer-Guide.md section 3). Add-only.
-- Table names as the guide gives them. Source tables take their "id" from the ERP / Power BI extract (lib/dist/import.ts);
-- the columns marked "app" are kept by the website and never written by an import. "tbl" for the guide's "table" (a
-- reserved word), as club_changes. Money in rupees.

CREATE TABLE IF NOT EXISTS "dist_project" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "state" TEXT, "category" TEXT, "client" TEXT,
  "loa_value" NUMERIC(18,2),
  "status" TEXT,
  "hod_user_id" TEXT, -- app
  "synced_at" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "dist_location" (
  "id" TEXT PRIMARY KEY,
  "project_id" TEXT NOT NULL,
  "loc_code" TEXT NOT NULL,
  "village" TEXT,
  "survey_done" BOOLEAN NOT NULL DEFAULT false,
  "jmr_done" BOOLEAN NOT NULL DEFAULT false,
  "physically_closed" BOOLEAN NOT NULL DEFAULT false,
  "supervisor" TEXT, -- the HOD / location supervisor as the source names him (site staff are not website users)
  "supervisor_user_id" TEXT -- app
);
CREATE INDEX IF NOT EXISTS "dist_location_project_id_idx" ON "dist_location" ("project_id");

CREATE TABLE IF NOT EXISTS "dist_boq_item" (
  "id" TEXT PRIMARY KEY,
  "project_id" TEXT NOT NULL,
  "item_code" TEXT NOT NULL,
  "item" TEXT,
  "boq_qty" DOUBLE PRECISION NOT NULL,
  "unit" TEXT,
  "sale_rate" NUMERIC(18,4) -- NULL = rate missing in the master (never shown as -100% value-add)
);
CREATE INDEX IF NOT EXISTS "dist_boq_item_project_item_idx" ON "dist_boq_item" ("project_id", "item_code");

CREATE TABLE IF NOT EXISTS "dist_po_line" (
  "id" TEXT PRIMARY KEY,
  "project_id" TEXT NOT NULL,
  "item_code" TEXT NOT NULL,
  "ordered_qty" DOUBLE PRECISION NOT NULL,
  "po_no" TEXT, "po_date" DATE
);
CREATE INDEX IF NOT EXISTS "dist_po_line_project_item_idx" ON "dist_po_line" ("project_id", "item_code");

CREATE TABLE IF NOT EXISTS "dist_issue" (
  "id" TEXT PRIMARY KEY,
  "project_id" TEXT NOT NULL,
  "item_code" TEXT NOT NULL,
  "issued_qty" DOUBLE PRECISION NOT NULL,
  "issue_value" NUMERIC(18,2),
  "date" DATE
);
CREATE INDEX IF NOT EXISTS "dist_issue_project_item_idx" ON "dist_issue" ("project_id", "item_code");

CREATE TABLE IF NOT EXISTS "dist_consumption" (
  "id" TEXT PRIMARY KEY,
  "project_id" TEXT NOT NULL,
  "contractor_id" TEXT,
  "item_code" TEXT NOT NULL,
  "consumed_qty" DOUBLE PRECISION NOT NULL,
  "date" DATE
);
CREATE INDEX IF NOT EXISTS "dist_consumption_project_item_idx" ON "dist_consumption" ("project_id", "item_code");
CREATE INDEX IF NOT EXISTS "dist_consumption_contractor_idx" ON "dist_consumption" ("contractor_id");

CREATE TABLE IF NOT EXISTS "dist_bill" (
  "bill_no" TEXT PRIMARY KEY,
  "project_id" TEXT NOT NULL REFERENCES "dist_project" ("id"),
  "bill_date" DATE NOT NULL,
  "party_bill_no" TEXT,
  "type" TEXT NOT NULL CHECK ("type" IN ('Supply','Erection','RA','PV','Final')),
  "amount" NUMERIC(18,2) NOT NULL,
  "allocated" NUMERIC(18,2) NOT NULL DEFAULT 0,
  "balance" NUMERIC(18,2) NOT NULL,
  -- app: the follow-up, never touched by an import
  "followup_stage" TEXT NOT NULL DEFAULT 'Followup Yet To Do' CHECK ("followup_stage" IN
    ('Followup Yet To Do','Submitted to client','Verified L1','Verified L2','Verified L3','Tech dept HQ','Verified & forwarded','Sent to Accounts','Released')),
  "owner_user_id" TEXT,
  "next_action_date" DATE,
  "last_contact_at" TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS "dist_bill_project_id_idx" ON "dist_bill" ("project_id");
CREATE INDEX IF NOT EXISTS "dist_bill_owner_user_id_idx" ON "dist_bill" ("owner_user_id");

CREATE TABLE IF NOT EXISTS "dist_followup_log" (
  "id" BIGSERIAL PRIMARY KEY,
  "bill_no" TEXT NOT NULL REFERENCES "dist_bill" ("bill_no"),
  "at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "by_user_id" TEXT NOT NULL,
  "contact_person" TEXT,
  "mode" TEXT NOT NULL CHECK ("mode" IN ('visit','call','mail','letter')),
  "note" TEXT NOT NULL,
  "stage_from" TEXT NOT NULL,
  "stage_to" TEXT NOT NULL,
  "next_action" TEXT,
  "next_date" DATE
);
CREATE INDEX IF NOT EXISTS "dist_followup_log_bill_no_idx" ON "dist_followup_log" ("bill_no", "at");

CREATE TABLE IF NOT EXISTS "dist_receipt" (
  "id" TEXT PRIMARY KEY,
  "project_id" TEXT,
  "client" TEXT,
  "date" DATE NOT NULL,
  "amount" NUMERIC(18,2) NOT NULL,
  "ref_no" TEXT
);
CREATE INDEX IF NOT EXISTS "dist_receipt_date_idx" ON "dist_receipt" ("date");

CREATE TABLE IF NOT EXISTS "dist_allocation" (
  "id" TEXT PRIMARY KEY,
  "receipt_id" TEXT NOT NULL,
  "bill_no" TEXT NOT NULL,
  "amount" NUMERIC(18,2) NOT NULL
);
CREATE INDEX IF NOT EXISTS "dist_allocation_bill_no_idx" ON "dist_allocation" ("bill_no");
CREATE INDEX IF NOT EXISTS "dist_allocation_receipt_id_idx" ON "dist_allocation" ("receipt_id");

CREATE TABLE IF NOT EXISTS "dist_note" (
  "id" TEXT PRIMARY KEY,
  "bill_no" TEXT NOT NULL,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('CN','DN','PV-CN','PV-DN')),
  "amount" NUMERIC(18,2) NOT NULL,
  "date" DATE
);
CREATE INDEX IF NOT EXISTS "dist_note_bill_no_idx" ON "dist_note" ("bill_no");

CREATE TABLE IF NOT EXISTS "dist_jv" (
  "id" TEXT PRIMARY KEY,
  "project_id" TEXT NOT NULL,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('P JV','NP JV')),
  "amount" NUMERIC(18,2) NOT NULL,
  "date" DATE
);

CREATE TABLE IF NOT EXISTS "dist_retention" (
  "id" TEXT PRIMARY KEY,
  "bill_no" TEXT NOT NULL,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('Interim','Final','Erection-Final')),
  "amount" NUMERIC(18,2) NOT NULL,
  "claimable_from" DATE, "claimed_on" DATE, "released_on" DATE
);
CREATE INDEX IF NOT EXISTS "dist_retention_bill_no_idx" ON "dist_retention" ("bill_no");

CREATE TABLE IF NOT EXISTS "dist_contractor" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "with_material" BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS "dist_contractor_bill" (
  "id" TEXT PRIMARY KEY,
  "contractor_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "bill_no" TEXT,
  "date" DATE,
  "item_code" TEXT,
  "qty" DOUBLE PRECISION,
  "amount" NUMERIC(18,2) NOT NULL
);
CREATE INDEX IF NOT EXISTS "dist_contractor_bill_contractor_project_idx" ON "dist_contractor_bill" ("contractor_id", "project_id");

CREATE TABLE IF NOT EXISTS "dist_contractor_payment" (
  "id" TEXT PRIMARY KEY,
  "contractor_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "date" DATE,
  "amount" NUMERIC(18,2) NOT NULL,
  "on_hold" BOOLEAN NOT NULL DEFAULT false, -- app (phase P3)
  "hold_reason" TEXT -- app
);
CREATE INDEX IF NOT EXISTS "dist_contractor_payment_contractor_project_idx" ON "dist_contractor_payment" ("contractor_id", "project_id");

CREATE TABLE IF NOT EXISTS "dist_fund_allocation" (
  "id" TEXT PRIMARY KEY,
  "advice_no" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "amount" NUMERIC(18,2) NOT NULL,
  "status" TEXT NOT NULL CHECK ("status" IN ('running','closed'))
);

CREATE TABLE IF NOT EXISTS "dist_flag" (
  "id" BIGSERIAL PRIMARY KEY,
  "rule_code" TEXT NOT NULL,
  "project_id" TEXT,
  "ref_key" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "raised_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "owner_user_id" TEXT,
  "status" TEXT NOT NULL DEFAULT 'open' CHECK ("status" IN ('open','done','waived')),
  "closed_by" TEXT, "closed_at" TIMESTAMPTZ
);
-- One open flag per rule and thing; a waived one stays waived until the MD's waiver is taken back.
CREATE UNIQUE INDEX IF NOT EXISTS "dist_flag_live_key" ON "dist_flag" ("rule_code", "ref_key") WHERE "status" <> 'done';

CREATE TABLE IF NOT EXISTS "dist_rule" (
  "id" SERIAL PRIMARY KEY,
  "code" TEXT NOT NULL,
  "topic" TEXT NOT NULL,
  "rule" TEXT NOT NULL,
  "condition" JSONB NOT NULL,
  "on_fail" TEXT NOT NULL,
  "given_on" DATE NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'proposed' CHECK ("status" IN ('proposed','approved','replaced','off')),
  "replaced_by" INTEGER REFERENCES "dist_rule" ("id")
);
CREATE INDEX IF NOT EXISTS "dist_rule_code_idx" ON "dist_rule" ("code");

CREATE TABLE IF NOT EXISTS "dist_change" (
  "id" BIGSERIAL PRIMARY KEY,
  "at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "by" TEXT NOT NULL, "tbl" TEXT NOT NULL, "key" TEXT NOT NULL, "field" TEXT NOT NULL,
  "old_value" TEXT, "new_value" TEXT
);
CREATE INDEX IF NOT EXISTS "dist_change_tbl_key_idx" ON "dist_change" ("tbl", "key");

CREATE TABLE IF NOT EXISTS "dist_sync_run" (
  "id" SERIAL PRIMARY KEY,
  "source" TEXT NOT NULL,
  "tbl" TEXT NOT NULL,
  "at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "rows" INTEGER NOT NULL DEFAULT 0,
  "ok" BOOLEAN NOT NULL,
  "note" TEXT -- rows left out and why, or the problem
);
CREATE INDEX IF NOT EXISTS "dist_sync_run_tbl_id_idx" ON "dist_sync_run" ("tbl", "id");
