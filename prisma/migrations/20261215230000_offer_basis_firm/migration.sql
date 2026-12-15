-- Offer basis fills in as FIRM unless variable is stated (Puja, 15-Dec-26). Lines already marked VARIABLE (or derived from the
-- docket's price basis) keep their value; a mail that says variable still sets VARIABLE on its lines.
UPDATE enquiry_item SET offer_basis = 'FIRM' WHERE offer_basis IS NULL;
ALTER TABLE enquiry_item ALTER COLUMN offer_basis SET DEFAULT 'FIRM';
