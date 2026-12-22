-- Drum purchase: the PO delivery escalation matrix (MD brief, 22-Dec-26). Per late PO line and level (1 = the first
-- senior, 2 = the MD): who said they escalated it and when, and the confirmation of the person it went to. Additive.
CREATE TABLE IF NOT EXISTS "dp_po_escalations" (
  "po_no" TEXT NOT NULL,
  "item_code" TEXT NOT NULL,
  "due" DATE NOT NULL,
  "level" INTEGER NOT NULL CHECK ("level" >= 1),
  "escalated_to" TEXT NOT NULL,
  "escalated_by" TEXT NOT NULL,
  "escalated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "confirmed_by" TEXT,
  "confirmed_at" TIMESTAMPTZ,
  "remark" TEXT,
  PRIMARY KEY ("po_no", "item_code", "due", "level")
);
