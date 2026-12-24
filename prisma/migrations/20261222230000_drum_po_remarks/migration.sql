-- Drum purchase: the remark on a PO's item, typed at any stage on Purchase > Packing material > Drum (user, 22-Dec-26).
-- Per PO and item, so it stays when the PO's due date is changed. Additive.
-- dp_po_escalations.remark (a remark typed only at the confirmation) is no longer read or written; it held nothing.
-- It is left in place so the version running during the deploy keeps working; drop it in a later migration.
CREATE TABLE IF NOT EXISTS "dp_po_remarks" (
  "po_no" TEXT NOT NULL,
  "item_code" TEXT NOT NULL,
  "remark" TEXT NOT NULL,
  "updated_by" TEXT NOT NULL,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("po_no", "item_code")
);
