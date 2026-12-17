# Developer Guide – Merging the Marketing Module into the Businessflow Dashboard

**Target website:** https://armouring-dashboard-v1.vercel.app/ (Businessflow Dashboard – Club & Run)
**For:** Bidyut Das and the development team, via Asmita Mallick
**Date:** 14 Dec 2026 · Version 1.0
**Read first:** 01-Project-Context and 02-Business-Workflow

---

## 0. Summary for the developer

Add a **Marketing** section in front of the existing Enquiry → Quotation → Contract flow. It brings in the local Tender dashboard data, adds a QR (Qualification Requirement) check against a Credentials Master and a Performance Certificate register, and tracks bid decisions, post-bid follow-up, BG/EMD, registrations and export opportunities. A won tender (L1 → order) must hand over to the existing `/contract` page with the same reference.

What we observed of the current site (confirm with the code):
- Next.js app on Vercel, theme colour `#1e3a8a`, page titles "… · Businessflow Dashboard".
- Login page with email/password and "Continue with Google"; protected routes redirect to `/login?callbackUrl=…`.
- Existing menu routes: `/enquiry` (→ `/enquiry/enquiries`), `/quotation`, `/contract`, `/kgp/factory/mc`, `/kgp/cards/production`, `/kgp/factory/offers`, `/kgp/factory/samples`, `/kgp/factory/di`, `/logistics`, `/flow`, `/asset`, `/kgp/connectors`, `/kgp/club-run` (+ `/inbox`, `/lots`, `/rules`), `/kgp/ppc`, `/kgp/drum-purchase`, `/kgp/factory/material`, `/kgp/factory/steel`, `/kgp/factory`, `/dhulagori/club-run`.
- Pages already offer Excel/PDF export and an "Ask" assistant button.

## 1. Non-negotiable rules

| # | Rule | What it means in code |
|---|---|---|
| R1 | Do not change or downgrade the existing theme | Reuse current layout, components, colours, fonts. No new design system. |
| R2 | ERP (Lighthouse) is master | Read customer, contract, invoice, past-supply data from ERP/connectors; never ask users to retype it. |
| R3 | No duplicate data entry | Tender data comes from the Tender dashboard sync; Puja's sheet is imported, not re-keyed. |
| R4 | Snapshot on issue | When a bid is submitted or a QR report is issued, store a frozen JSON snapshot. Later changes appear as "current status" beside it, never overwrite. |
| R5 | Rules are admin-editable | All thresholds (days-left warning, ageing limits, fit logic weights, blocked prices) live in a rules table with an admin screen, like `/kgp/club-run/rules`. |
| R6 | Mail is the connecting string | Each stage change can link the Gmail message/thread ID that triggered it. |
| R7 | Verified certificates only | A performance certificate can be attached to a bid only if `verification_status = Verified`. No upload path creates a "Verified" record without verifier name and date. |
| R8 | Audit trail | Every create/update stores user, timestamp, old value, new value. |
| R9 | Approvals one by one | Approval queue shows one item at a time to the MD with Approve / Reject / Hold + note. |
| R10 | Role-based views | Operator (simple), Manager (detailed), MD (summary). Same data, different density. |

## 2. Navigation and routes

Add a top-level **Marketing** group placed **before Enquiry** in the menu.

| Route | Screen | Phase |
|---|---|---|
| `/marketing` | Marketing home – KPIs: open tenders, closing in 7 days, bid decisions waiting, L1 pending order, money locked in BG/EMD, certificate drive progress | 1 |
| `/marketing/tenders` | Tender list (domestic + export filter), days-left, stage, fit | 1 |
| `/marketing/tenders/[id]` | Tender detail: extracted fields, QR lines, fit result, decision, costing checks, submission, result, linked mails | 1 |
| `/marketing/qr` | QR check workbench (tender QR vs credentials) | 2 |
| `/marketing/credentials` | Credentials Master: supply records, type tests, financials | 2 |
| `/marketing/certificates` | Performance Certificate register + collection drive | 1 |
| `/marketing/trial` | 10-tender trial log of Puja's QR route | 2 |
| `/marketing/followup` | Price-bid-not-opened ageing, L1 tracker, viability review | 2 |
| `/marketing/bg-emd` | BG and EMD register, refund/recovery | 3 |
| `/marketing/registrations` | Vendor registrations with validity | 3 |
| `/marketing/export` | Live export tenders + repeat buyers watchlist | 1 |
| `/marketing/rules` | Admin rules for the module | 1 |
| `/marketing/actions` | Management Action Tracker (replaces the Google Sheet) | 1 |

## 3. Data model

Field names are suggestions; keep the site's existing naming style. `id` is the internal primary key; all tables also carry `created_by, created_at, updated_by, updated_at`.

### 3.1 Tender
| Field | Type | Notes |
|---|---|---|
| tender_ref | string, unique | Our reference, e.g. `TND-2026-0001`; carried into Enquiry/Contract |
| source | enum | TenderTiger, GeM, IREPS, Project, Export, Private |
| source_id | string | ID in the Tender dashboard / portal |
| nit_no | string | Tender / NIT no. with date |
| client_name, client_id | string | client_id links to ERP customer when known |
| work_description | text | |
| product_group | enum | LT cable, HT cable, AB cable, Covered conductor, Bare conductor (ACSR/AAAC/AL59), HTLS, EPC, Other |
| quantity, unit | number, enum(m, km, MT, lot) | Tender Status Sheet holds metres |
| country | string | default India |
| funding | string | e.g. World Bank, AfDB, AFD+EU (export) |
| last_submission_date, opening_date | datetime | |
| days_left | computed | last_submission_date − today (local date, IST) |
| tender_fee, emd_amount, estimated_cost | money (INR or currency) | |
| currency | string | INR default |
| bid_validity_days, contract_period_days | int | |
| price_type | enum | Firm, Variable (PV) |
| document_link | url | |
| stage | enum | see §4 |
| fit_result | enum | Fit, Gap, Not fit, Not checked |
| owner_user_id | ref | |

### 3.2 TenderExtraction (from AI document agent)
`tender_id, emd_payment_mode, documents_required (array), special_conditions, raw_summary, extracted_at, extractor_version`.

### 3.3 QRRequirement (one row per QR line)
| Field | Type | Notes |
|---|---|---|
| tender_id | ref | |
| qr_type | enum | Technical, Financial |
| category | enum | Supply experience, Single order value, Type test, Turnover, Net worth, Manufacturing capacity, Certificate (ISO/BIS), Other |
| product_group | enum | as Tender |
| requirement_text | text | exact wording from tender |
| min_value, value_unit | number, string | e.g. 300 km in last 7 years; ₹50 Cr avg turnover 3 years |
| period_years | int | look-back window |
| proof_required | text | e.g. "Performance certificate from end user" |
| match_status | enum | Met, Partly, Not met, Unchecked |
| matched_evidence_ids | array | CredentialSupply / Certificate / TypeTest / Financial ids |
| gap_note | text | |

### 3.4 Credentials Master
- **CredentialSupply** – past supply: `customer_id, customer_name, product_group, product_description, voltage_grade, size, po_no, po_date, quantity, unit, value, supply_start, supply_end, erp_contract_ref, end_user`.
- **TypeTest** – `product_group, size, voltage_grade, lab (NABL/CPRI/ERDA…), report_no, report_date, valid_until, file`.
- **FinancialYear** – `fy, turnover, net_worth, audited (bool), file`.
- **CompanyCertificate** – ISO, BIS licence etc. with validity.

### 3.5 PerformanceCertificate
| Field | Type | Notes |
|---|---|---|
| supply_id | ref CredentialSupply | |
| customer_name, issuer_name, issuer_designation | string | |
| certificate_no, issue_date | string, date | |
| product_group, quantity_covered | | |
| file | file ref | scanned copy |
| received_via | enum | Email, Courier, Hand, Portal |
| source_mail_id | string | Gmail message/thread id |
| verification_status | enum | Received, Verification sent, Verified, Rejected |
| verified_by, verified_on, verification_method | | required for Verified |

### 3.6 CertificateRequest (collection drive)
`supply_id, customer_contact, requested_on, request_mail_id, reminder_count, last_reminder_on, status (To request, Requested, Reminder sent, Received, Refused, Not reachable), owner_user_id`.

### 3.7 QRTrialLog (10-tender trial)
`tender_id, trial_no (1–10), time_taken_hours, gaps_found, report_accepted_by_team (bool), client_query_on_qr (bool), remarks, reviewed_by`. Lock after 10 entries; show summary.

### 3.8 BidDecision
`tender_id, proposal (Bid, No bid), reason, proposed_by, approver_id, decision (Approved, Rejected, Hold), decided_on, note`.

### 3.9 CostingCheck
`tender_id, drum_cost_quoted, drum_cost_standard, inspection_cost_quoted, inspection_cost_standard, variance_flag, blocked_price_hit (bool), blocked_items (array)`.

### 3.10 Submission and Result
`tender_id, submitted_on, emd_mode (DD, BG, Online, Exempt-MSE, Other), emd_ref, submission_mail_id, snapshot_json` and `result (L1, L2, L3+, Lost, Cancelled, Awaiting), result_date, our_price, l1_price, order_received (bool), contract_ref`.

### 3.11 ViabilityReview (Asmita)
`tender_id, price_type, viable (bool), reason, reviewed_by, reviewed_on`.

### 3.12 BG and EMD
- **BG** – `bg_no, bank, amount, beneficiary, purpose (Project, Manufacturing, Bid), tender_id/contract_ref, issue_date, expiry_date, hard_copy_received (bool), refund_applied_on, released_on, owner (Nobo), status`.
- **EMD** – `tender_id, mode, amount, paid_on, refund_due_on, refunded_on, written_off_in_erp (bool), recovery_status, owner (Sajal)`.

### 3.13 Registration
`utility_name, registration_type (Vendor, Enlistment, Empanelment, Renewal), products, reg_no, valid_from, valid_until, renewal_owner, file`.

### 3.14 ExportBuyer (watchlist)
`country, utility, last_purchase, last_tender_status, note, link, register_status`.

### 3.15 ActionItem (Management Action Tracker)
`area (BG, EMD, Tender review, Registration, Tender search, Post participation, Costing, Private enquiry, AI development), action, owner, amount_or_count, age_trigger, next_action, due_date, status (Pending, In progress, Completed, On hold), management_note`.

### 3.16 Rule (admin)
`key, value, description, updated_by, updated_at`. Seed values in §6.

## 4. Stage machine for a Tender

```
New → Under review → QR checked → Bid proposed → Bid approved ─┐
  │                                    └→ No bid (closed)       │
  └→ Dropped (not relevant)                                     ▼
                         Costing → Submitted → Price opened → L1 → Order received → Contract (/contract)
                                         │                    └→ Not L1 (closed, viability review)
                                         └→ Cancelled / Bid validity expired
```
Allowed transitions only; each transition writes an audit row and can carry a mail id. "Submitted" writes the snapshot (R4).

## 5. Business logic (the formulas)

1. **Days left** = `last_submission_date (IST date) − today (IST date)`. Red if `≤ rule.days_left_red` (default 7), amber if `≤ rule.days_left_amber` (default 15).
2. **QR line match** (Phase 2):
   - Supply experience: sum `CredentialSupply.quantity` for same `product_group` (and size/voltage if the QR says so) with `supply_end` within `period_years` → Met if ≥ `min_value`; Partly if met only with supplies that lack a Verified certificate when the QR demands one; else Not met.
   - Single order value: any one supply with `value ≥ min_value` → Met.
   - Turnover: average of last N audited FY turnover ≥ min → Met. Net worth: latest audited ≥ min (or positive, as worded).
   - Type test: a TypeTest with same product/size/voltage and `valid_until ≥ submission date` (or within tender's allowed age) → Met.
3. **Tender fit:** all lines Met → Fit; any Not met in a mandatory line → Not fit; otherwise Gap. Missing-document list = all Partly lines with what is missing.
4. **Price bid not opened:** `today − submitted_on > rule.price_unopened_days` (default 90) and result Awaiting → list; flag "validity expired" if `submitted_on + bid_validity_days < today`.
5. **BG refund due:** `today − expiry_date > rule.bg_refund_days` (default 180) and not released → list for refund application.
6. **Registration renewal:** remind at `valid_until − rule.reg_renewal_days` (default 30).
7. **Costing variance:** flag if `|quoted − standard| / standard > rule.cost_variance_pct` (default 10%) for drum or inspection cost.
8. **Blocked prices:** if an item in the price schedule matches the blocked-price master (4 prices), stop the quotation for private enquiries until approved.
9. **Certificate drive progress** = Verified ÷ total past supplies in scope.

## 6. Seed rules

| key | default |
|---|---|
| days_left_red | 7 |
| days_left_amber | 15 |
| price_unopened_days | 90 |
| bg_refund_days | 180 |
| reg_renewal_days | 30 |
| cost_variance_pct | 10 |
| certificate_reminder_days | 7 |
| qr_trial_size | 10 |

## 7. Integrations

| Source | Method | Notes |
|---|---|---|
| Local Tender dashboard 192.168.1.190:3126 (Docker, local DB) | Scheduled sync job on the local network pushes new/updated tenders and AI extractions to the website's API (`POST /api/marketing/tenders/sync`) with a service token | Vercel cannot call a private 192.168.x.x address; push from inside the LAN or use a secure tunnel. Idempotent on `source + source_id`. |
| Tender Status Sheet (Google Sheet, Puja) | One-time import of history + daily read via the site's existing Google connector (`/kgp/connectors`) | Map columns per §8. |
| Puja's QR / past-supply database | Import into CredentialSupply once location is confirmed | Keep her as data owner. |
| ERP (Lighthouse) | Existing connector – customers, contracts, invoices for past supplies | ERP wins on any conflict. |
| Gmail | Store message/thread IDs only, open in Gmail on click | For certificate requests, submissions, results. |
| Export Tenders – Live List | One-time import of both tabs | Then maintained in `/marketing/export`. |
| Tender Tracking Management Report | One-time import of Management Action Tracker | Then maintained in `/marketing/actions`. |
| Quotation terminal 192.168.1.190:4173 | Pass `tender_ref` when a tender moves to quotation | Same LAN restriction as above. |

### Suggested API endpoints
```
GET  /api/marketing/tenders?stage=&source=&daysLeftLte=
GET  /api/marketing/tenders/:id
POST /api/marketing/tenders/sync              (service token, LAN job)
POST /api/marketing/tenders/:id/transition    {to, note, mailId}
GET  /api/marketing/tenders/:id/qr
POST /api/marketing/tenders/:id/qr/check      (runs §5.2, returns fit + gaps)
GET  /api/marketing/certificates?status=&product=
POST /api/marketing/certificates/requests     (create drive entries)
PATCH /api/marketing/certificates/:id/verify  {method, verifiedBy}
GET  /api/marketing/followup                  (price unopened, L1 pending)
GET  /api/marketing/bg-emd
GET/PUT /api/marketing/rules                  (admin only)
```

## 8. Import mapping – Tender Status Sheet ("Form Responses 2")

| Sheet column | Tender field |
|---|---|
| Timestamp | created_at |
| Tender For | company (LASER / group) |
| Type of Tender | tender_type |
| Tender No / NIT No with Date | nit_no |
| Name of Work / Item Description | work_description |
| Total Quantity in Meter | quantity (unit = m) |
| Name of the Client | client_name |
| Last Date of Submission | last_submission_date |
| Tender Opening Date | opening_date |
| Cost of Tender / Tender Fee | tender_fee |
| EMD Amount | emd_amount |
| Estimated Cost | estimated_cost |
| Bid Validity (in Days) | bid_validity_days |
| Contract Period in Days | contract_period_days |
| Website Link | document_link |
| tender participated | stage (YES → Submitted, else Dropped/No bid) |
| COSTING ATTACHED | costing_attached flag |

Dates in the sheet are mixed formats (e.g. `31-Jul-2023` and `31/07/2023`) – parse both as IST, DD/MM.

## 9. Hand-over to existing pages

- **Tender → Enquiry:** a Bid-approved tender can create an Enquiry record pre-filled with client, items, quantities, `tender_ref`.
- **L1 / Order received → Sales Contract:** button "Create contract" opens `/contract` pre-filled; store `contract_ref` back on the tender.
- From there the existing flow (MC → Production Order → Club & Run → Cards → Inspection → DI → Invoice → Payment) continues unchanged.
- `/flow` should show the Marketing stages as the first block of the business flow.

## 10. Screens – what each must show

- **Marketing home:** six tiles (open tenders, closing ≤7 days, decisions waiting, L1 pending order, BG+EMD locked ₹, certificate drive %), then a list of tenders closing soonest. MD view = tiles only plus approval queue.
- **Tender detail:** header (client, NIT, days left, stage chip), tabs: Summary · QR & Fit · Documents · Costing checks · Submission · Result · Mails · History.
- **QR & Fit tab:** table of QR lines with Met/Partly/Not met chips and linked evidence; "Missing documents" box; "Issue QR report" (creates snapshot PDF/Excel).
- **Certificates:** filters by product/customer/status; bulk "Create requests"; reminder due list.
- **Follow-up:** three lists – price not opened > 90 days, L1 pending order, viability review pending.
- **BG/EMD:** totals by year and status; owner filter (Nobo, Sajal).
- Every list: Excel and PDF export (same as existing pages), search, and the "Ask" assistant.

## 11. Access

| Role | Can |
|---|---|
| Tender executive | Create/update tenders, QR lines, certificate requests |
| QR owner (Puja) | Run QR check, issue QR report, trial log |
| Reviewer (Asmita) | Viability reviews |
| Finance (Sajal, Nobo) | BG/EMD |
| Manager | Propose bid/no bid, transitions |
| MD / Admin | Approve, edit rules, see all |

## 12. Build phases

| Phase | Scope | Done when |
|---|---|---|
| 1 | Menu + routes, Tender list/detail with sync from Tender dashboard, Tender Status Sheet import, Certificates register + drive, Export page, Rules, Action Tracker | Live tenders visible with days left; certificate drive running; action tracker replaces the sheet |
| 2 | Credentials Master, QR lines + automatic fit, QR report snapshot, 10-tender trial log, Follow-up lists, Viability reviews | 10 trial tenders logged through the website |
| 3 | BG/EMD, Registrations, costing variance + blocked prices, hand-over to Enquiry/Contract, /flow update | Tender-to-contract path works end to end with the same reference |

## 13. Acceptance checks

1. A tender added in the Tender dashboard appears on `/marketing/tenders` after the next sync, once (no duplicates on re-sync).
2. Days left changes at midnight IST, not UTC.
3. A certificate cannot be attached to a bid unless Verified with verifier and date.
4. After "Submitted", changing the tender's EMD shows as current status; the snapshot keeps the old value.
5. Changing `days_left_red` in rules changes the colouring without a deploy.
6. Bid-approved tender creates an Enquiry with the same `tender_ref`; L1 creates a contract link back.
7. Existing pages and theme look exactly as before.

## 14. Open items (owner)

1. Location and columns of Puja's QR database – Puja.
2. Sync method from 192.168.1.190 to Vercel (LAN push job vs tunnel) – Bidyut with AI team.
3. Which company's credentials count for QR – MD.
4. Owner of the certificate collection drive – MD.
5. Definition of "usable" for the 10-tender trial – MD with Puja.


## 15. Market intelligence (user, 17-Dec-26)

`/marketing/awards`: projects won by others, matched with the enquiries on read (`awardRows` in `lib/tables/defs-marketing.ts`).
The list is one JSON value in `app_setting` (`market_awards`); until the first change the seed of `lib/marketing/awards-seed.ts` shows.
The page is output only: new rows come from the daily job `GET /api/jobs/market-awards` (Vercel Cron, Claude web search; Distribution EPC
daily, the other segments every third day). Found rows are "To check"; the reviews count every row but those marked Not relevant.
Rule `award_missed_days` (Marketing rules): after how many days without an enquiry an award is Missed. No contractor is written to from here.

### 15.1 Competitors' buyers (user, 17-Dec-26)

`GET /api/jobs/maker-supplies` (Vercel Cron, every 15 minutes, at most 600 documents a day, twelve sites opened and eight documents read at a time, the makers in turn) reads the public websites of the makers in `lib/marketing/makers.ts`; the whole process is
described at the top of `lib/marketing/supplies.ts`. Walk the site (robots.txt, 30 pages, 2 links deep), queue supply lists, client pages and certificates, read each (text, or scanned
pages as pictures) with Claude Haiku into buyer, product, km, year, project, order no. and the buyer's office contact. Kept in `app_setting`: `maker_supplies` (rows) and
`maker_supplies_state` (queue, what was read). Tabs "By competitor" (one row per maker), "Competitors' buyers" (one row per buyer, matched with enquiries) and "Their supplies". To add a maker: one line in `makers.ts`.
No person's name is stored, and nothing is sent to a buyer from here.

### 15.2 Who won our tenders (user, 17-Dec-26)

`lib/marketing/tender-winners.ts`, tab "Who won our tenders" (`mkt-tender-winners`), job `/api/jobs/tender-winners` every hour. Contractors' enquiries of type Tender of the last 540 days are put together when most items have the same quantity (ERP quotation lines, else the enquiry's lines) or the tender number is the same. Winner: a contract with us, the award list, the web search (4 tenders a run, 24 a day, from 30 days after the last enquiry, at most 3 tries); else a party that later sent a Purchase enquiry for the same utility and item is "Likely". JSON in `app_setting`: `market_tender_winners` (the list), `market_tender_winner_web`.
