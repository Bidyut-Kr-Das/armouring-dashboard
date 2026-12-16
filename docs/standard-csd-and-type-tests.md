# Standard CSD and Type test reports (16-Dec-26)

Source: Samrat's Google Sheet "CSD UPLOADING/TYPE TEST ATTACHMENT" (`1j71WgAQ3TKoPZ65alBsdGEcrwKNh_aDuEsn3w_eKNYs`), duplicate in Laser Drive
`1Jkn8csdJOIj29bMTjDlG2l_XkqaQXeAQ8l7HDeTwV3k`. Data: `lib/tender/standard/csd.json`, `type-tests.json`, `test-names.json`. Shown on Masters and under 1 Enquiry.

**CSD check.** Item code and name against the ERP item master sheet (exact); item type = its Item Level 3 name. In the PDF: ERP code and drawing no.
= the row's code; title and product name = the item name; for power and control cables also the layers drawn (conductor metal, insulation, armour)
against the name. Scanned or unreadable drawings were read by OCR. Not checked: the number of cores drawn, and the layers of AB cable, covered
conductor and bare conductor. Only a drawing that "Matches" is offered on an enquiry line (`standardCsd`).

**Title block.** Company name must be LASER POWER & INFRA LIMITED; Designed, Checked, Approved, date and edition filled.

**Type tests.** Every page was read by OCR; a test is listed when the report names it (`test-names.json`), with the first page that does. A person
should confirm before a report is sent. Validity: 5 years from issue; 2 more for a report valid at CEA's letter of 17-09-2021, only with the letter
enclosed (`type-test-validity.ts`). That letter says "valid up to 30-09-2022", so a QR line met only this way is "Partly", never "Met".
The QR check (`lib/marketing/qr-write.ts`) reads these reports with the Type Test ledger and compares the tests the requirement names.
