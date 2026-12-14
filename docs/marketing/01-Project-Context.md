# Marketing Project – Full Context

**For:** Asmita Mallick (and the Club & Run / Businessflow Dashboard developers)
**From:** Deepak Goel, CMD, Laser Power & Infra Ltd
**Date:** 14 Dec 2026
**Purpose:** Everything discussed so far in the "Marketing" project, so it can be merged into the Businessflow Dashboard (Club & Run website): https://armouring-dashboard-v1.vercel.app/

---

## 1. In one paragraph

The Marketing project is about rediscovering, organising and optimising the complete marketing process – from finding a tender to the point it becomes a sales contract. Today this work sits in several separate places (TenderTiger data on the local Tender dashboard, Puja's Tender Status Sheet, the Tender Tracking Management Report, an Export Tenders list, and people's mailboxes). The decision now is to bring it into the **Businessflow Dashboard** as the front end of the company's enquiry-to-payment flow, so that one website covers **Tender → Enquiry → Quotation → Sales Contract → MC → Production → Inspection → DI → Invoice → Payment**.

## 2. Where the merge fits

The Businessflow Dashboard already has (from its menu):

| Already in the website | Route |
|---|---|
| Enquiry | /enquiry |
| Quotation | /quotation (quotation terminal also on 192.168.1.190:4173) |
| Sales Contract | /contract |
| MC | /kgp/factory/mc |
| Club & Run plan, lots, rules, inbox | /kgp/club-run (+ /lots, /rules, /inbox) |
| Production cards | /kgp/cards/production |
| PPC | /kgp/ppc |
| Inspection offers, samples, DI | /kgp/factory/offers, /samples, /di |
| Material, steel, drum purchase | /kgp/factory/material, /steel, /kgp/drum-purchase |
| Logistics, Flow, Asset, Connectors | /logistics, /flow, /asset, /kgp/connectors |
| Dhulagori Club & Run | /dhulagori/club-run |

What is **missing** is everything that happens **before an enquiry**: finding tenders, reading tender documents, checking qualification requirements (QR), keeping performance certificates and credentials ready, the bid decision, BG/EMD money, and post-bid follow-up. That is the Marketing module.

The MD had already decided (9 Dec 2026) that the Tender dashboard (192.168.1.190:3126/v2/tenders) must be included in this business flow.

## 3. What has been discussed so far

### 3.1 Tender review meeting (1 Jun 2026) – "Notes - Tender" and "Tender Tracking Management Report"

Present: MD secretary, Puja Agarwal; team Arpan, Arindam, Rammohan.

- **Current Tender dashboard:** hosted on a local server using Docker. Data comes from TenderTiger, is filtered by custom logic and stored in a local database. AI is used for elimination logic and for reading tender documents into summary reports (EMD, payment mode, requirements). It is the team's own coded agent.
- **Gaps raised by MD:**
  1. Technical and financial QR of every tender must be extracted.
  2. The system does not yet compare tender QR with Laser's own qualifications – must be built.
  3. Project-tender search is incomplete and is critical. Timelines slipped; team must come back proactively with demos.
- **Action areas (owner):**
  - BG (Nobo): project BGs expired but hard copy not received; manufacturing BG hard copies (2025: 18 BGs, ₹7.24 Cr; 2021-24: 12 BGs, ₹1.09 Cr); refund application for all BGs beyond 6 months.
  - EMD (Sajal): 14 tenders over 7 years old, cash EMD ₹17.98 lakh written off in ERP; cash EMD by year 2021 ₹4.45 L, 2022 ₹1.36 L, 2023 (amount to confirm), 2024 ₹30.28 L, 2025 ₹34.53 L – reconcile and recover.
  - BG list (Kaushal, GMD): complete list of expired BGs with number, amount, beneficiary, expiry, release/refund status.
  - Tender review: 23 tenders where price bid not opened after 3+ months – capture bid validity date; list of expired bids with price unopened. "We are L1" cases to be tracked to order.
  - Registration / enlistment / renewal / empanelment validity to be tracked.
  - Tender search: GeM market and Railway (IREPS) sites.
  - Post-participation assessment (**Asmita**): firm-price and variable-price bids – viable / not viable, with reason.
  - Costing: assessment is that mistakes are being made in **drum cost** and **inspection cost** – review and quantify.
  - Private enquiry quotation policy: master sheet of 4 prices that are not to be quoted, mapped against the item schedule.
  - AI development (Arpan & AI team): project tender search, QR extraction, tender document requirement extraction.

### 3.2 Export opportunity (24 Nov 2026) – "Export Tenders – Live List" sheet

- Overseas tenders for power cable, conductor and transmission EPC were researched and put in a sheet with two tabs: **Live Tenders** (7 open) and **Watch – Repeat Buyers** (10 utilities).
- Best fit: Nigeria TCN 330 kV double-circuit twin-conductor lines (AFD + EU funded), bids due 14 Jan 2027 – bid as JV or supply conductor to the EPC bidder.
- Others: Ethiopia and Mozambique World Bank EPC (supply conductor to EPC bidders), Kenya cable/conductor framework (buyer to verify), Pakistan NGC 500 kV (low – eligibility and trade restrictions), Türkiye and Zambia (to check).
- Repeat buyers to watch / register with: Kenya REREC, ZESCO, UETCL, Botswana BPC, NamPower, Rwanda EUCL, Eskom (90% local content – not open), Pakistan DISCOs, Jordan NEPCO, Bangladesh BREB.
- Sheet logic: "Days left" counts down automatically; fit rating High / Medium / Low / Check.

### 3.3 Qualification Requirement – QR (11 Dec 2026)

- QR in every tender has two parts: **technical** (experience, supply record, type test) and **financial** (turnover, net worth).
- A client tender asked (first verbally, then by mail) for **performance certificates for AB cable and Triple AC conductor**.
- **Performance certificates are the biggest QR challenge.** No drive was ever run to collect them for past supplies. A **collection drive** from customers already supplied is now being planned.
- **Puja Agarwal is building a database** that maps every past supply against each client's QR so that the right performance-certificate report can be produced per tender.
- **Decision:** the next **10 tenders** will use Puja's new route for QR. After those 10, the team will judge whether the route is usable.

### 3.4 Performance Certificate (11 Dec 2026)

- A separate discussion was opened on collecting performance certificates. Client / starting point not yet fixed.
- **Rule for the system:** only certificates received from, and verifiable with, the issuing customer are stored and used in any bid. Every certificate carries its source (who issued it, when, how received) and a verification status.

## 4. Existing data sources (to connect, not duplicate)

| Source | Owner | What it has |
|---|---|---|
| Tender dashboard, 192.168.1.190:3126/v2/tenders (local Docker + local DB) | Arpan & AI team | TenderTiger tenders, filtered; AI document summaries |
| Tender Status Sheet (Google Form responses since 2023) | Puja Agarwal | Tender no., work, qty (m), client, submission/opening dates, tender fee, EMD, estimated cost, bid validity, contract period, link, participated Y/N, costing attached |
| Tender Tracking Management Report (Google Sheet) | MD | Management Action Tracker, Dashboard Data Map, Discussion Note |
| Notes - Tender (Google Doc, 1 Jun 2026) | MD secretary | Meeting notes above |
| Export Tenders – Live List (Claude Sheet) | MD | Live overseas tenders + repeat buyers |
| GEM Tender Result (Google Sheet) | Tech support | GeM tender results |
| Puja's QR / past-supply database | Puja Agarwal | Being built – location to be confirmed |
| ERP (Lighthouse) | – | Sales contracts, MC, production orders, invoices (master for all transactional data) |

## 5. Standing principles carried from the Club & Run work

1. **ERP is master.** Marketing data that exists in ERP is read from ERP, never re-typed.
2. **Do not change or downgrade the existing theme** of the website (navy #1e3a8a, current layout).
3. **Snapshot rule:** anything issued (a bid document, a QR report, a card) keeps its original figures; later changes show separately as "current status".
4. **Admin-editable rules:** thresholds and rules (e.g. days-left warning, QR fit logic) are editable by admin, not hard-coded.
5. **Every stage is connected and backed up;** emails are the "string" that closes gaps between stages – each stage records the mail that moved it.
6. **Built for every user:** simple view for operators, detailed view for managers, summary view for MD.
7. **Decisions one by one:** items needing MD approval are presented one at a time.

## 6. Open points to confirm before build

1. Where Puja's QR / past-supply database lives (Google Sheet or local DB) and its columns.
2. API or DB access to the local Tender dashboard (192.168.1.190:3126) from the Vercel-hosted site – needs a secure tunnel or a sync job, since Vercel cannot reach a 192.168.x.x address directly.
3. Which company's credentials go into the Credentials Master (Laser Power & Infra Ltd, and whether group companies are also used for QR).
4. Who owns the performance-certificate collection drive (sales team or tender team).
5. Format of the 10-tender trial review (what counts as "usable").

## 7. People

| Person | Role in this module |
|---|---|
| Deepak Goel (MD) | Approver, decisions |
| Asmita Mallick | Receives this pack; post-participation viability; coordination of merge |
| Puja Agarwal | Tender Status Sheet; QR / past-supply database; 10-tender trial |
| Arpan, Arindam, Rammohan (AI team) | Tender dashboard, document extraction, QR extraction, project search |
| Bidyut Das | Businessflow Dashboard (Club & Run) developer |
| Sajal | EMD recovery, customer payments, export bid follow-up |
| Nobo | BG hard copies and refunds |
| Kaushal (GMD) | Expired BG list |
| Chandan Gupta | BD & Marketing |
| Sambhu Chakraborty | Tender team |
