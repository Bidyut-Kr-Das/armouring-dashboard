-- Drum purchase: the drum material GRN lines that name their PO (ERP ITX_RECENT, which holds only the last few days),
-- kept from each sync so a GRN counts on its own PO line (user, 22-Dec-26). Additive.
CREATE TABLE IF NOT EXISTS "dp_grn_lines" (
  "vr_no" TEXT NOT NULL,
  "sl_no" TEXT NOT NULL,
  "day" DATE NOT NULL,
  "item_code" TEXT NOT NULL,
  "qty" DOUBLE PRECISION NOT NULL,
  "po_no" TEXT NOT NULL,
  PRIMARY KEY ("vr_no", "sl_no")
);
