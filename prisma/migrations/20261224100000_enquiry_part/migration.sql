-- A docket's two parts (user, 24-Dec-26): cable (C) and conductor (CO). Each item line carries its part; NULL = not decided yet.
-- part_source: 'words', 'ai', 'ai-unsure:<hash of the line's text>' (part still NULL), or the person who set it by hand.
ALTER TABLE enquiry_item ADD COLUMN part TEXT CHECK (part IN ('C', 'CO')), ADD COLUMN part_source TEXT;

-- A part's own values on a docket that holds both kinds. NULL = the docket's own value (SmartsheetTender / enquiry) still holds.
CREATE TABLE enquiry_part (
  docket_no      TEXT NOT NULL,
  part           TEXT NOT NULL CHECK (part IN ('C', 'CO')),
  status         TEXT,
  allocated_to   TEXT,
  quotation_no   TEXT,
  quotation_date DATE,
  updated_at     TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  updated_by     TEXT,
  PRIMARY KEY (docket_no, part)
);
