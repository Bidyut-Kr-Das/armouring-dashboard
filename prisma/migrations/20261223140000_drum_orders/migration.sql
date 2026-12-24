-- Drum purchase orders (guide of 23-Dec-26): place order, PO no., receipts, vendor details and rates. Additive.
-- Never point a foreign key at dp_po_lines: each sync deletes and rebuilds it. Join on PO no. + item code.
ALTER TABLE "dp_requisitions"
  ADD COLUMN IF NOT EXISTS "need_by" DATE,
  ADD COLUMN IF NOT EXISTS "sheet_ref" TEXT,
  ADD COLUMN IF NOT EXISTS "closed_by" TEXT,
  ADD COLUMN IF NOT EXISTS "closed_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "close_reason" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "dp_requisitions_sheet_ref_key" ON "dp_requisitions" ("sheet_ref");

-- One order is one vendor and one plant; several requisitions share it through dp_order_reqs.
CREATE TABLE IF NOT EXISTS "dp_orders" (
  "id" SERIAL PRIMARY KEY,
  "plant" TEXT NOT NULL CHECK ("plant" IN ('kgp','dhulagori')),
  "vendor" TEXT NOT NULL REFERENCES "dp_vendors" ("name") ON UPDATE CASCADE,
  "ordered_on" DATE NOT NULL,
  "promised_on" DATE,
  "po_no" TEXT, "po_by" TEXT, "po_at" TIMESTAMPTZ,
  "status" TEXT NOT NULL DEFAULT 'OPEN' CHECK ("status" IN ('OPEN','CANCELLED')),
  "source" TEXT NOT NULL DEFAULT 'app' CHECK ("source" IN ('app','opening')),
  -- Opening orders only: GRNs dated on or before this day are already in the sheet's delivered figure.
  "receipts_after" DATE,
  "remark" TEXT, "cancel_reason" TEXT,
  "created_by" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "dp_orders_po_no_idx" ON "dp_orders" ("po_no");

CREATE TABLE IF NOT EXISTS "dp_order_lines" (
  "id" SERIAL PRIMARY KEY,
  "order_id" INTEGER NOT NULL REFERENCES "dp_orders" ("id"),
  "item_code" TEXT NOT NULL REFERENCES "dp_items" ("code"),
  "qty" DOUBLE PRECISION NOT NULL CHECK ("qty" > 0),
  "rate" DOUBLE PRECISION CHECK ("rate" IS NULL OR "rate" >= 0),
  UNIQUE ("order_id", "item_code")
);

-- The part of an order line that covers a requisition. A line may hold more than its requisitions (a minimum order).
CREATE TABLE IF NOT EXISTS "dp_order_reqs" (
  "line_id" INTEGER NOT NULL REFERENCES "dp_order_lines" ("id"),
  "req_no" INTEGER NOT NULL REFERENCES "dp_requisitions" ("req_no"),
  "qty" DOUBLE PRECISION NOT NULL CHECK ("qty" > 0),
  PRIMARY KEY ("line_id", "req_no")
);
CREATE INDEX IF NOT EXISTS "dp_order_reqs_req_no_idx" ON "dp_order_reqs" ("req_no");

-- Material arrived, typed by purchase or stores; matched to its ERP GRN line when that comes.
CREATE TABLE IF NOT EXISTS "dp_receipts" (
  "id" SERIAL PRIMARY KEY,
  "line_id" INTEGER NOT NULL REFERENCES "dp_order_lines" ("id"),
  "qty" DOUBLE PRECISION NOT NULL CHECK ("qty" > 0),
  "arrived_on" DATE NOT NULL,
  "invoice_no" TEXT, "photo_path" TEXT, "note" TEXT,
  "grn_vr_no" TEXT, "grn_sl_no" TEXT, "matched_by" TEXT,
  "cancelled_at" TIMESTAMPTZ, "cancelled_by" TEXT,
  "created_by" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (("grn_vr_no" IS NULL) = ("grn_sl_no" IS NULL))
);
CREATE INDEX IF NOT EXISTS "dp_receipts_line_id_idx" ON "dp_receipts" ("line_id");
CREATE UNIQUE INDEX IF NOT EXISTS "dp_receipts_grn_key"
  ON "dp_receipts" ("grn_vr_no", "grn_sl_no") WHERE "cancelled_at" IS NULL;

ALTER TABLE "dp_vendors"
  ADD COLUMN IF NOT EXISTS "supplier_code" TEXT,
  ADD COLUMN IF NOT EXISTS "phone" TEXT,
  ADD COLUMN IF NOT EXISTS "email" TEXT;

CREATE TABLE IF NOT EXISTS "dp_vendor_rates" (
  "id" SERIAL PRIMARY KEY,
  "vendor" TEXT NOT NULL REFERENCES "dp_vendors" ("name") ON UPDATE CASCADE,
  "item_code" TEXT NOT NULL REFERENCES "dp_items" ("code"),
  "plant" TEXT NOT NULL CHECK ("plant" IN ('kgp','dhulagori')),
  "rate" DOUBLE PRECISION NOT NULL CHECK ("rate" > 0),
  "as_of" DATE,
  "source" TEXT NOT NULL,
  "confirmed_by" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "dp_vendor_rates_item_plant_idx" ON "dp_vendor_rates" ("item_code", "plant");
