# Marketing Business Workflow – In Simple Terms

**For:** Asmita Mallick and everyone who will use the Marketing part of the Businessflow Dashboard
**Date:** 14 Dec 2026

---

## The whole journey in one line

**Find tender → Read tender → Check if we qualify → Decide to bid → Price it → Submit → Follow up → Win (L1) → Becomes Enquiry/Contract in the existing website.**

Running alongside: **Performance certificates, BG/EMD money, registrations, export opportunities.**

```
 FIND ──► READ ──► QUALIFY? ──► DECIDE ──► PRICE ──► SUBMIT ──► FOLLOW UP ──► WON (L1) ──► Sales Contract (/contract)
  │         │          │                                              │
  │         │          └── uses: Credentials Master + Performance Certificates
  │         └── AI extracts EMD, payment terms, documents needed, QR
  └── sources: TenderTiger, GeM, IREPS, project tenders, export portals
                                                                     └── also: BG/EMD return, viability review
```

---

## Step 1 – Find the tender

- **What happens:** New tenders come in every day from TenderTiger (already on our Tender dashboard), plus GeM, Railway (IREPS) and project tenders. Export tenders come from international portals.
- **Who:** Tender team / AI team (search), Puja (logging).
- **What the website shows:** one list of all new tenders with client, product, quantity, last date and **days left** (counts down by itself).
- **Rule:** a tender with fewer than the set number of days left (admin sets it, e.g. 7) turns red.

## Step 2 – Read the tender

- **What happens:** the tender document is read (by our own AI agent) and the key points are pulled out:
  - EMD amount and how to pay it
  - Tender fee, bid validity, contract period
  - Documents that must be submitted
  - **QR – Qualification Requirement:**
    - *Technical QR* – past experience, supply record of the same product, type tests
    - *Financial QR* – turnover, net worth
- **What the website shows:** a tender page with these points filled in, and a link to the original document.

## Step 3 – Do we qualify? (QR check)

- **What happens:** each QR line is compared with what Laser already has:
  - our **Credentials Master** – past supplies, type test reports, turnover and net worth by year
  - our **Performance Certificates** – certificates received from customers for supplies made
- **Result for each QR line:** Met (we meet it) / Partly (document missing) / Not met (we do not meet it).
- **Result for the tender:** **Fit / Gap / Not fit**, with the list of missing documents.
- **Who:** Puja (her new route), checked by tender team.
- **Trial:** for the **next 10 tenders** this check is done by Puja's new route, and each one is logged (time taken, gaps found, was the report accepted). After 10, MD decides if the route is kept.

## Step 4 – Performance certificates (runs all the time)

- **Why:** clients ask for performance certificates (e.g. for AB cable, Triple AC conductor). We never collected them for past supplies, so we often cannot show them.
- **What happens:**
  1. List every past supply (customer, product, PO, quantity, year) – from ERP / Puja's database.
  2. Send a request to each customer for a performance certificate.
  3. Track: Requested → Reminder sent → Received → Verified.
  4. Store the certificate with its source (who signed, date, mail it came with).
- **Rule:** only certificates **received from the customer and verified** can be used in a bid. Nothing is made or edited internally.
- **What the website shows:** certificate register, by product and by customer, with status and a "missing for this tender" view.

## Step 5 – Decide to bid

- **What happens:** with the Fit/Gap result, EMD amount and days left in front of them, the team proposes **Bid / No bid**.
- **Who decides:** as per approval level; MD approves important ones, **one by one**.
- **Website:** Bid decision button with reason; decision is saved with date and person.

## Step 6 – Price it (costing)

- **What happens:** costing is prepared for the tender.
- **Checks the website must show:**
  - **Drum cost** and **inspection cost** – these were found to be going wrong; the website shows the quoted assumption next to the standard/actual.
  - **Quotation policy (private enquiries):** 4 prices that must not be quoted are blocked against the item schedule.
- **Price type:** Firm price or Variable (PV) price.

## Step 7 – Submit

- **What happens:** bid submitted with EMD (or BG / exemption).
- **Website:** marks submitted, records EMD mode, amount and reference, and attaches the submission mail.

## Step 8 – Follow up after submission

- **Price bid not opened after 3 months:** website lists these with bid validity date; expired-validity bids are flagged.
- **Result:** L1 / L2 / … / Lost / Cancelled.
- **We are L1:** tracked until the order comes; then it moves to **Sales Contract** in the existing website (same tender number carried forward).
- **Post-participation assessment (Asmita):** for every bid – was it viable or not viable (firm price and variable price separately), with reason.

## Step 9 – Money locked in tenders (BG / EMD)

- **EMD:** each EMD is followed until it is refunded or adjusted. Old cash EMDs (2021–2025, and 14 tenders over 7 years) are shown for recovery. Owner: Sajal.
- **BG:** expiry date, hard copy received or not, refund applied or not. Any BG over 6 months past its purpose gets a refund application. Owners: Nobo, Kaushal (GMD list).

## Step 10 – Registrations

- Vendor registration, enlistment, empanelment with each utility – with **validity date** and a renewal reminder before expiry.

## Step 11 – Export opportunities

- Live overseas tenders with days left and fit (High / Medium / Low / Check).
- **Repeat buyers** list – utilities that buy our products regularly, where we should register as a supplier.
- Same flow as above once we decide to bid (QR, certificates, costing).

---

## Who looks at what

| User | Sees |
|---|---|
| Tender executive | New tenders, days left, documents needed, missing certificates |
| Puja | QR check, past-supply mapping, 10-tender trial log |
| Asmita | Viability review after bidding |
| Sajal / Nobo | EMD and BG lists |
| Manager | Bid/No-bid queue, L1 follow-up, price-not-opened list |
| MD | One summary: open tenders, decisions waiting, L1 pending, money locked in BG/EMD, certificate drive progress |

## Simple rules the system must follow

1. Nothing is typed twice – if it is in ERP or the Tender dashboard, the website reads it.
2. Every stage records the mail that moved it.
3. Once a bid is submitted, its figures are frozen; later changes show separately.
4. Rules and limits are changed by admin, not by the developer.
5. Only verified customer certificates are used in bids.
