-- The contact number typed in Sales Enquiry 3, on its own (user, 23-Dec-26): "contactNo" can also be edited in the app, this one only follows the sheet.
ALTER TABLE "SmartsheetTender" ADD COLUMN "salesContactNo" TEXT;

-- Every enquiry so far, from the copy of that sheet's column; and an "NA" kept in "contactNo" since before the sheet was given the number.
UPDATE "SmartsheetTender" t SET "salesContactNo" = nullif(btrim(e.enquiry_contact_no), ''),
       "contactNo" = CASE WHEN coalesce(t."contactNo", '') !~ '[0-9]' AND e.enquiry_contact_no ~ '[0-9]' THEN btrim(e.enquiry_contact_no) ELSE t."contactNo" END
  FROM enquiry e WHERE btrim(e.docket_no) = t."docketNumber" AND nullif(btrim(e.enquiry_contact_no), '') IS NOT NULL;
