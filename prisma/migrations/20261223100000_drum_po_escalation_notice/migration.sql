-- Drum purchase: what was sent (mail, WhatsApp) to the person a late PO was escalated to, in words, kept on the
-- escalation record so the page shows whether the message went (user, 23-Dec-26). Additive.
ALTER TABLE "dp_po_escalations" ADD COLUMN IF NOT EXISTS "notice" TEXT;
