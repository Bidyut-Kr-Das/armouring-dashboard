# Enquiry logging – parallel run rules (Puja, 15-Dec-26)

Decisions from the review of the enquiry-to-costing chain. Code: migration `20261215160000_app_docket_series`,
`lib/tender/enquiry-write.ts`, `lib/tender/mail-ingest.ts`, `lib/tables/defs-tender.ts`.

## 1. Docket number

- The app creates the docket automatically from the enquiry mail (and from the New enquiry form).
- The app issues the number itself, in the Smartsheet series with the suffix `-A`: the next number after the highest ENQ number
  held (Smartsheet's or the app's), with the year part of that latest docket. Example: `ENQ-22484-25-26-A`.
- No more `PENDING-n` numbers for new enquiries.

## 2. Parallel run with Smartsheet

- For a few days the team keeps entering enquiries in Smartsheet too, to study the gaps between the two processes.
- From the parallel-run start (setting `ENQUIRY_PARALLEL_FROM`, default 2026-12-15) a new mail is matched only against app dockets
  and older Smartsheet enquiries; a Smartsheet enquiry of the parallel period does not stop the app from issuing its own docket.
- When the same enquiry arrives from Smartsheet, its ENQ number is stored on the app docket (`enquiry.smartsheet_docket_no`).
  Nothing is retired or merged: both rows stay. The Enquiries list shows "Created in" (App / Smartsheet) and
  "Parallel docket (App / Smartsheet)" on both rows.
- Merging later: drop the `-A` or take the Smartsheet number, as decided at the end of the parallel run.

## 3. Smartsheet fields in the app

- All 63 Sales Enquiry columns and all 49 Item List columns exist in the app (checked by Smartsheet column ID, 15-Dec-26).
- Fields Smartsheet computed itself are now filled by the app on its own dockets:

| Field | Rule |
|---|---|
| Account Holder | Party master built from all past enquiries (all Smartsheet sheets + app); the latest enquiry of the party wins (view `v_party_account_holder`). Taken again when the party is edited. Unknown party: blank, to be assigned. |
| CONTACT LIST OF AC HOLDER | The client's contact details (contact person, phone, email) read from the enquiry mail – not the account holder's list. |
| Difference in Days | Entry date minus enquiry date. |
| No. of Enquiries / Orders since 2018 | Counts for the party over every enquiry held since 1-Jan-2018; an order = an enquiry with a contract no. |
| Duplicate no | Auto: earlier enquiries of the same party and utility with a same item (ERP code or item name), within 90 days. |
| MARKETING TEAM JOB COUNT | Not filled: the account holder's job count is automated elsewhere. |
| Item: STD LENGTH | Standard length master (CIRCULARS "STD DRUM MAP", by ERP code), only when the line has none. |
| Item: ENQUIRY STATUS, Quotation No. | Copied from the enquiry, kept in step when the enquiry changes. |

## 4. Item dropdown

- The ERP item dropdown lists the items that have a BOM in MASTER BOM ACTUAL (NON CHAIN BOM) first, then the rest of the ERP item list.
- MASTER BOM ACTUAL is also a source for item proposal (step 3).

## 5. Enquiries list

- Item Name and Tender Qty: the app-edited fields when set, else the docket's own item lines (new dockets showed blank).

## 6. Docket to costing in one run (step 3)

- No approval step between the mail and the costing: the same run creates the docket, proposes the items
  (`lib/tender/item-propose.ts`) and runs the draft costing for Touhid's review.
- Item proposal, per open line (lines already proposed or marked STOP are left alone):
  1. history of the same item text – same utility first, then same party, then any past enquiry (most used, newest first);
  2. else the description (cores × size, kV, Cu/Al, armour strip/wire, XLPE/PVC, ACSR/AAAC/AAC/covered conductor, AL-59, code name)
     against the ERP item list, items with a BOM in MASTER BOM ACTUAL first;
  3. no match: the line stays blank with a remark and appears in the No ERP code list.
- Every proposal writes how it was made in "Remarks of proposer"; ties are flagged "check".

- Parallel run for items: each app line also shows the item Smartsheet proposed for the same line of the paired Smartsheet docket
  (matched on the party item text). Page "Item check (app vs Smartsheet)" (table `tq-item-compare`) lists every line with
  Match = Same / Different (highlighted) / Line not in Smartsheet / Not proposed in Smartsheet / Not proposed in app.
- Every Different line carries "Why different": how the app made its proposal, each point where Smartsheet's item differs
  (type, code name, AL-59, cores, size, kV, Cu/Al, armour, insulation) and which one the party's own text supports – or that the
  text is silent, so Smartsheet may have followed the utility's practice or the spec – plus how often each item was used before
  for the same item text and utility. Refreshed after every mail run and Smartsheet sync.

## 7. Item lines under the docket

- The Smartsheet item list is no longer a separate sheet in the app's view: on the Enquiries list each docket has a chevron that
  opens its item lines (party item, qty, item proposed by the app with std length, item proposed in Smartsheet, match badge).
  The shared table has the feature (`expand` in components/table), so other lists can use it too.

## 8. Firm and variable (PV) offers (step 4, Puja 15-Dec-26)

- Every item line has its own **Offer basis** column: FIRM or VARIABLE. A blank line follows the docket's price basis.
  The mail reading fills it when the mail states it (with the mail's words as proof).
- The **base date is recorded on each line** (`base_date`), with **Base date source** saying where it came from
  (the mail's words, check 1 / check 2, or "typed by <user>").
- The PV clause is kept in **separate columns per line**: PV formula (IEEMA / CACMAI / OTHER), base date, PV terms
  (offer / dispatch / delivery basis), index rule (days code), ceiling (fraction). Page: Enquiry > Offer basis and PV terms.
- **Base rate** of a VARIABLE line = DAILY RM RATES on that line's base date. FIRM lines use today's rates. A docket can mix both
  (run policy MIXED); the daily re-cost re-costs FIRM and MIXED runs, and VARIABLE lines keep their base-date rates.
- **Missing base date on a VARIABLE line**: the mail and its attachment text are checked twice before anything is sent:
  check 1 = text scan for base-date wording with a date; check 2 = an independent AI read asked only about the base date
  (its quote must be in the mail). A date from either check fills the line. The client is emailed for the base date only
  when both checks ran and found no date and no mention. If the mail talks about the base date without a date, the checks
  disagree, or check 2 cannot run, nothing is sent and the case is HELD for the account holder. A docket is mailed once;
  every check and mail is logged (`pv_base_date_query`). The mail goes through the n8n quote-mail workflow, CC from setting
  `pv_base_date_cc` (else `price_move_cc`).
- Until the base date comes, a VARIABLE line is costed at today's rates with a flag, and re-costed when the date is entered.
- The cost sheet prints the PV clause summary per variable line and flags a missing base date, terms or index rule.
  The costing Excel has an OFFER BASIS AND PV tab.
- **PV calculation sheet for today's realisation** (Quotation and Cost > PV realisation today): per VARIABLE line of the latest
  costing run, base price (base-date rates) + PV today (IEEMA linear formula with PV ITEM FACTORS, ceiling applied only when stated;
  no ceiling stated = no ceiling, Puja 15-Dec-26) = realisation today, against the same item costed at today's rates; gap and gap %. CACMAI and conductor formulas are
  not verified yet: their PV is left blank with the reason.

## 9. GTP, CSD and drum drawing per item line (Puja 15-Dec-26)

- Docket columns renamed in the app (Smartsheet titles unchanged for the import): GTP / CSD / DD (Marketing Team) become
  "... required (AI-generated on a click)"; GTP format, final CSD / DD attachment and attachment-process columns become the
  AI-generated GTP / CSD / drum drawing attachment and status columns. The docket remains the repository of all documents.
- Item-line columns "ACCOUNT HOLDER UPDATE (TS ATTACHED / GTP ATTACHED)" are hidden: not required.
- Each line has GTP / CSD / drum drawing required (blank = the docket's requirement). A document is made only when required,
  and only on a click (button on the line under the docket). A GTP click runs AUTO GTP for that one ERP item; app dockets
  give the run their lines from the app. Every click is logged (item_document).
- CSD and drum drawing generators are not built yet: a click is recorded as NOT BUILT.
- Each line shows Sunilji's past GTP: the Real GTP (GTP sheet's Drive links) of the docket's Smartsheet twin, else of the latest
  other docket with the same ERP item. Page: Enquiry > GTP, CSD and drum drawing.

## 10. Export costing (Puja, 14/15-Dec-26; Mozambique tender ENQ-22200)

- A docket for a country other than India is an export costing.
- Export drum cost per drum = (drum cost + outer lagging) x 1.5. Lagging: 22 mm planks round the flange periphery,
  CFT = pi x flange dia (m) x overall width (m) x 0.022 x 35.315, at Rs 340/CFT (PF26Y-00643). Drum size from STD DRUM COST
  (F x B x T x flange thickness, inches); overall width = T + 2 x flange thickness. A drum cost typed under Costing inputs is
  taken as the final export drum cost.
- Containers: drums per container = lower of the space limit (drums standing on flanges, better of axis across or along;
  drums up to 1,000 kg may be laid flat, 2 tiers) and the weight limit (cable kg/km x length + lagging wood at 650 kg/m3;
  drum tare is in no master yet). Mixed loading of all lines: containers = the larger of the space share and the weight
  share, rounded up. Cheapest of all 40 ft HQ, all 20 ft HQ, or 40 ft HQ with the remainder in 20 ft HQ.
- FOB: Rs 40,000 per 40 ft HQ, Rs 35,000 per 20 ft HQ, shared over the lines by their share of the load; FOB per km replaces
  inland freight. The "loaded alone" count is shown beside the mixed count. 40 ft HQ: 12,030 x 2,350 x 2,690 mm, door 2,585,
  payload 26 t, 100 mm for lashing. 20 ft HQ: 5,898 x 2,352 x 2,698 mm, payload 26 t (standard figures, to confirm).
- The enquiry has no lot column yet: the whole docket is planned as one lot (two lots are never mixed once lots are recorded).
- Laser is not an MSME: MSME-only export benefits (such as interest subvention) do not apply.
- Mozambique VA history for reference: 2021 costing 6 % conductor / 10 % AB cable; ENQ-7628 (2022) 8 % / 16 %;
  ENQ-22200 R0 (Dec 2026) 4 % / 10 %; profit 0 in all.

## 11. Pending dockets, enquiry list and costing comparison (Puja, 15-Dec-26)

- Pending = no quotation no. (not quoted yet); no costing = not costed yet. Priority: 1 Laser Tender, 2 Purchase, 3 Tender,
  4 Budgetary; newest first. Offer basis defaults to FIRM unless the enquiry says variable; PV columns only for variable.
- Enquiry list: each item line's fields are columns; an opened docket shows each line as its own row; common fields once on the
  docket row. Filters on line columns find every docket with a matching line. Quick-filter badges below the figures.
- Status: last update date, time and who (short) under the comment; history kept; from the second update an AI next step.
- Access: an account holder sees only their own dockets (matched to the sign-in by name); admin sees all.
- Costing: the AI costing sheet (from these rules), the costing team's sheet (Google Sheet "Cost") and a column of the
  differences with reasons; the same for GTP, CSD and drum drawing (AI document, existing document, differences).

## 11a. GTP generation and the final GTP mail (Puja, 11 and 15-Dec-26)

- Every GTP value follows the value-source rule (project doc GTP_VALUE_SOURCE_RULE.md): 1 tender spec (clause cited), 2 the
  referenced IS / IEC table (thickness rows by the calculated diameter under the layer, IS 10462-1), 3 calculation (marked CALC),
  4 Laser practice with Sunilji's factory values as the reference. No source: blank and flagged, never a guess.
- In the app: the tender spec now decides every parameter it states (not only standard, core colours, marking and drum length);
  IS 7098-2 Table 4 gives the HT XLPE insulation thickness; Tables 5-7 need the calculated diameters, which are not built yet
  (flagged). Master values (Specification Master, BOM, factory BOM) are labelled Laser practice and flagged until checked
  against Sunilji's value.
- The final GTP goes out as ONE PDF ("GTP and CSD - <docket> - <items>.pdf"), as a reply on the docket's thread to the account
  holder, CC techsupport, Soumyashree, enquiry@, Sunil Sharma, Devesh, Sambhu, Praveen Paul; body "PFA the GTP & Drawings (CSD)
  against Docket No. ... (M/s ...) for ..." plus the reviewer's instructions to modify. Reference mails: ENQ-22412 (15-Dec-26),
  Solar DC cable (11-Dec-26), Adani PO 23131724 (10-Nov-26). Send is off until the sending mailbox is connected.

## 12. Working rules for changes

- Errors found are fixed in this codebase; Claude asks Puja one point at a time before changing behaviour.
- Item proposal (step 3) follows the rules in the LASER costing project: never mark "party item not clear"; propose from
  same-utility history, same-party history, BOQ context, normal practice, then IS; rows marked STOP are skipped;
  "NO ERP CODE" only when no code exists; where the proposed item does not match the spec, write a remark and make the GTP per spec.
