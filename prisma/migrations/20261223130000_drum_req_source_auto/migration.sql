-- Drum purchase: system indents are saved with source 'auto', which the CHECK of 12-Dec-26 refused, so none was ever
-- saved (the job hid the error). Widens the CHECK; nothing is removed, so the version running during the deploy keeps working.
ALTER TABLE "dp_requisitions" DROP CONSTRAINT IF EXISTS "dp_requisitions_source_check";
ALTER TABLE "dp_requisitions" ADD CONSTRAINT "dp_requisitions_source_check"
  CHECK ("source" IN ('sheet','app','draft','auto'));

-- Outer legging 42" and the packing gutka are drum material bought on POs, but an item with no ERP stock is not in the
-- item list, so its PO lines were not tracked. The ERP stock sync corrects the name and unit when it finds the item.
INSERT INTO "dp_items" ("code", "name", "kind", "unit") VALUES
  ('SP0500069', 'OUTER LEGGING 42" X 22 MM HARD', 'outer_batten', 'CFT'),
  ('SP0300090', 'PACKING GUTKA', 'gutka', 'PCS')
ON CONFLICT ("code") DO NOTHING;
