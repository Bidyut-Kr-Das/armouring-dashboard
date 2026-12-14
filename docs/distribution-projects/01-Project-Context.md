# Distribution Projects Module – 01 Project Context

**For:** Asmita Mallick (lead), Bidyut Das (build)
**From:** Deepak Goel (MD), Laser Power & Infra Ltd.
**Date:** 14-Dec-2026
**Website:** https://armouring-dashboard-v1.vercel.app/ (Businessflow Dashboard)

---

## 1. What this module is

Laser Power & Infra runs EPC **power distribution projects** for state utilities: RDSS packages, AIIB (Assam), NBPDCL / SBPDCL (Bihar), RWSS overhead tanks (Odisha), HVDS and similar jobs, in Bihar, Assam, West Bengal, UP, Jharkhand, J&K, Odisha, Rajasthan, Haryana, Uttarakhand and Togo.

Today these projects are tracked in the Power BI report **"PROJECT PAYMENT FOLLOWUP"** (18 pages). It shows billing, outstanding, retention, contractor payments, material issue and site progress, but:

- it is read-only, so nobody can record a follow-up or an action in it;
- several pages open with a saved filter and some totals are wrong;
- 97% of outstanding shows "Followup Yet To Do", so the follow-up status is not being kept.

**Goal:** build this as the **Distribution Projects module** inside the Businessflow Dashboard. It is the EPC side of the last stages of the business flow (**Invoice → Payment follow-up**), and it must let people *act*: own a bill, move it through follow-up stages, log every contact, and raise red flags automatically.

## 2. Where the Businessflow Dashboard stands today

The website already has (Kharagpur, with Dhulagori/Poly Park being added):

| Area | What it does now |
|---|---|
| Login | `/login` – user login; MD-only actions are permission-checked |
| Club & Run plan (`/kgp/club-run`) | Lots (PL-001 …) in run order, state (Running / Next / Queued / Waiting / Done / Draft – MD approval due), km left, % done, expected finish, Club & Run gain (setups saved) |
| Stage progress | Per lot: conductor → insulation → laying → inner → armouring → outer (HT: conductor → Sioplas → curing → Poly Park) |
| Machine timeline | Jobs by machine and day, with feed |
| Expected delivery plan | Party, order, cable, km left, lot, FG date, customer date, on-time, drums; Excel export |
| Production cards | 4 KGP cards (machine plan, labour, drum requirement, drum assembly), versioned and frozen on issue |
| MD rules | Rule table (codes like CR-E-22, KGP-M-11A) with exact conditions and what to do on failure; every change logged |
| "Ask" | In-app assistant entry point (planned: guided mode for all, AI mode for MD) |

**Full business flow planned for this website** (MD, 9-Dec-26):
Enquiry → Quotation → Sales Contract → MC → Production Order → Production Planning → Production Tracking → Inspection Offer → Nomination → Inspection Entry → NABL Reports → DI → DI Entry → Financial Clearance → Invoice → **Payment follow-up**.
The Tender dashboard and the Marketing module (pack sent to you today) feed the front of this flow. Curing is being merged in, and the whole app becomes "Production Planning and Control" on the production side.

The MD's standing wishes for the whole app apply here too:
- waterproof cycle, well connected, with backups at each stage;
- emails are the "string" that clears gaps between stages;
- linked by cost centre (purchases, logistics, raw material, consumables);
- usable by every kind of user (simple, smart, management, MD), with the Laser logo and the existing theme (**do not change or downgrade the theme**).

## 3. Headline numbers (Power BI review, 30-Oct-2026)

Values in Rs crore. These are for context and for the first tally check only. The live module must show fresh data.

| Item | Value |
|---|---|
| Actual OS (all projects) | 980.44 |
| Bill-wise OS (balance debit) | 856.57 |
| Total billed / allocated | 2,262.66 / 1,406.09 |
| Retention receivable | 479.52 (Interim 205.90, Final 228.43, Erection-Final 45.19) |
| Credit notes / Debit notes | 319.76 / 69.28 |
| Unallocated balance | 355.65 |
| Advance with client | 47.25 |
| Deduction JVs | 195.31 (P JV 135.65, NP JV 59.66) |
| **Net investment (all projects)** | **965.28** |
| Total paid to contractors (life to date) | 675.25 |
| Cumulative payment received | 3,589.04 |
| LOA / billed / balance to bill | 6,033.89 / 4,442.24 / 1,593.66 |

**Top outstanding projects (Actual OS):** RDSS-Kanpur 97.77, RDSS Nadia PK-29 65.24, RDSS ED-Udhampur 60.67, Capacity Enhancement PSS-NBPDCL 48.57, RDSS-Dhanbad 48.45, SBPDCL 33KV New Line 48.16, RDSS Howrah PK-7 47.59, Badarpur RDSS Pkg-2 39.58, Capacity Augmentation PSS-SBPDCL 39.03, RDSS Gorakhpur 33.84.

**By state (Actual OS):** Bihar 176.66, Assam 157.44, West Bengal 148.36, UP 131.61, Jharkhand 122.28, J&K 82.64, Odisha 62.12, Rajasthan 58.95, Haryana 31.07, Togo 5.48, Uttarakhand 3.84.

## 4. Red flags found in the review (what the module must catch by itself)

| # | Red flag | Example from review |
|---|---|---|
| A | Follow-up not started | 831.45 of 856.57 Cr (97%) is "Followup Yet To Do" |
| B | Very old bills | JP223-00610 (13.99 Cr) and JP223-00691 (12.41 Cr), 1,306 days open, party bill "NOT MENTIONED" |
| C | Retention not claimed | 479.52 Cr receivable; 482.85 Cr claimable per RA consumption |
| D | Contractor bill more than ERP consumption | Gorakhpur: bills 270.33 vs ERP consumption 218.52 (PG clamp billed 14,308 vs issued 3,312) |
| E | Contractor overpaid | Without-material contractors: paid 26.85 vs billed 24.30 (2.54 Cr excess), yet fund requirement still 5.71 |
| F | Cost booked, sale not booked | Pali, Reasi, Sriganganagar, RDSS-Bihar at −100% value-add |
| G | JMR done but survey not done | 1,664 locations |
| H | Execution slowdown | Daily consumption zero 18–21 Oct; only 23% of LOC physically closed |
| I | No site owner | WB RDSS: 7,728 of 8,156 locations with no HOD / supervisor |
| J | Purchase not ordered | RDSS-Sasaram: 4.03 lakh of 19.42 lakh BOQ qty ordered |
| K | Balance to bill | 1,593.66 Cr of LOA still to bill |
| L | PV (price variation) not raised | PV DN raised only 1.82 Cr against a 967.57 Cr PV sale base |
| M | Loss-making items | Overhead tanks with negative profit (Kudapada, Rabaga, Khandokata, Banky) |
| N | Idle stock / low RA | Badarpur store stock 33.56 Cr; Bongaigaon last RA only 0.45 |

## 5. Power BI pages to carry over (18)

1 Payment Followup · 2 Payment Received · 3 Progress Report (Qty) · 4 Progress Report (Value) · 5 Issue Control · 6 Fund Allocation Details · 7 Purchase Requirement · 8 Contractor Wise · 9 Without Materials Issued Contractor · 10 RA Bill vs Retention Claim · 11 Total Paid to Contractor · 12 PV · 13 M2M BOM Not Received · 14 Over Head Tank · 15 JMR Done but Survey Not Done · 16 Contractor Bill Consumption vs ERP · 17 Net Investment · 18 Contractor SRN vs RA Sale.

## 6. Data-quality faults in Power BI (do not copy them)

- Issue Control total is negative (−13,179).
- Purchase Requirement value-add shows −100% because the sale rate is blank in the master.
- Overhead Tank "% of billing" totals 2190%.
- Contractor SRN "cost budget profit %" shows absurd values (e.g. 159,600,351%).
- A blank, unnamed category row in the value-add table (543%).
- Follow-up status not maintained.
- Pages open with saved filters (e.g. Payment Received on AIIB-Bongaigaon, Purchase on RDSS-Sasaram).
- M2M BOM page: drawing weight 0 for all items (BOM not uploaded).

## 7. People

| Person | Role here |
|---|---|
| Deepak Goel (MD) | Owner; approves rules, payments holds, write-offs |
| Devesh Goel, Akshat Goel | Directors; follow up project heads |
| Meghdut Bhattacharya | Internal audit; runs the Monthly Project Progress Report |
| Project HODs (e.g. Durgapada Maity – RDSS Sasaram; Mirja Bellal – Udhampur / Reasi RDSS) | Own site progress, survey/JMR, contractor bills |
| Accounts | Allocation of receipts, credit/debit notes, JVs |
| Asmita Mallick | Module lead and review |
| Bidyut Das | Build in the website |

## 8. Open points (Asmita to reply on each)

1. **Data source:** can we read the Power BI dataset directly, or do we pull the same tables from ERP (Lighthouse)? Name the tables.
2. **Refresh:** how often (Club & Run uses 11:47 and 16:47 IST)?
3. **Follow-up stages:** confirm the list in the Business Workflow (taken from Power BI).
4. **Owner per bill:** who is the follow-up owner – project HOD, a central follow-up desk, or accounts?
5. **Thresholds:** days for "old bill", retention due date rule, PV raise rule – MD to confirm; until then show "to confirm".
6. **Contractor payment hold:** may the module put a hold on contractor payment when bills exceed ERP consumption, or only flag it?
7. **Access:** which users see which projects/states.
