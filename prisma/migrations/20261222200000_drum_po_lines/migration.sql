-- Drum purchase: drum material PO lines (Power BI purchase history: ordered, due date) with the ERP GRNs received
-- against them, filled oldest due first, for the pending-GRN escalation (user 22-Dec-26). A sync replaces it.
CREATE TABLE IF NOT EXISTS "dp_po_lines" (
  "po_no" TEXT NOT NULL,
  "item_code" TEXT NOT NULL,
  "item_name" TEXT NOT NULL,
  "ordered" DOUBLE PRECISION NOT NULL,
  "due" DATE NOT NULL,
  "received" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "pending" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "as_of" TIMESTAMPTZ NOT NULL,
  PRIMARY KEY ("po_no", "item_code", "due")
);
CREATE INDEX IF NOT EXISTS "dp_po_lines_item_code_idx" ON "dp_po_lines" ("item_code");
