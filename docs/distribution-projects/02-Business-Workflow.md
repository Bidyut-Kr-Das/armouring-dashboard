# Distribution Projects Module – 02 Business Workflow (in simple terms)

**Date:** 14-Dec-2026 · **For:** Asmita Mallick, Bidyut Das

This is how a distribution project moves from winning the order to getting the last rupee, and what the module must do at each step. Read it like a story; the Developer Guide has the technical detail.

---

## The whole flow in one line

**Order won (LOA)** → **Survey & JMR** → **Material bought & sent to site** → **Contractor does the work** → **We bill the client (RA / supply / erection / PV)** → **Bill follow-up until paid** → **Money received & matched to bills** → **Retention released** → **Contractor paid (only for work really done)** → **Project closed** → **Net investment back to zero**.

---

## Step 1 – Order won (LOA)

- The utility gives a **Letter of Award (LOA)** with a value, a BOQ (list of items and quantities) and the area (circle, district, villages).
- The project is created in the module with: project name, state, category (e.g. RDSS-UP, AIIB-Assam), client, LOA value, HOD.
- **Module shows:** LOA value, billed so far, **balance to bill**.

## Step 2 – Survey and JMR

- Site team **surveys** each location (LOC) and fixes what is needed.
- **JMR** (joint measurement with the client) confirms what was done.
- Every location must have an **HOD / location supervisor**.
- **Red flags:**
  - JMR done but survey not done.
  - Location with no HOD / supervisor.
  - Material issued more than the survey BOQ.

## Step 3 – Material bought and sent to site

- Purchase orders are raised against the BOQ, and material is **issued** from store to site.
- **Module shows:** BOQ qty → ordered qty → issued qty → consumed qty, per item.
- **Red flags:**
  - BOQ items not ordered.
  - Sale rate missing in the master, so value-add shows −100%.
  - Store stock lying idle at site.

## Step 4 – Contractor does the work

- Erection contractors work on site. Some get material from us; some work "without material".
- Contractor bills come in, and we record consumption in ERP.
- **The golden rule: pay the contractor only for what ERP says was consumed.**
- **Red flags:**
  - Contractor bill quantity more than ERP issue or consumption → audit before paying.
  - Contractor paid more than the bills received (negative outstanding) → no new fund requirement for him.

## Step 5 – We bill the client

- **RA bills** (running account) for supply and erection, as work progresses.
- **PV bills** (price variation) when metal prices move: a debit note when the price went up, a credit note when it went down.
- Every bill has: bill no, date, party (client) bill no, project, type, amount.
- **Red flags:**
  - Cost booked but no sale booked (value-add −100%), so RA billing must be pushed.
  - PV not raised.
  - Party bill number "NOT MENTIONED".

## Step 6 – Bill follow-up until paid (the heart of this module)

Every unpaid bill has **one owner** and **one follow-up stage**. The stages (as in Power BI today):

1. **Followup Yet To Do** – nobody has started
2. **Submitted to client**
3. **Verified L1**
4. **Verified L2**
5. **Verified L3**
6. **Tech dept HQ**
7. **Verified & forwarded**
8. **Sent to Accounts** (client's accounts)
9. **Released** – payment released by the client

For each bill, the owner records **every contact**: date, who was met or called, what was said, the next action and the next date. The module reminds the owner on the next date and escalates if nothing moves.

- **Red flags:**
  - Bill still "Yet To Do".
  - Bill stuck in one stage too long.
  - Bill very old (e.g. more than 365 days; MD to confirm the number).

## Step 7 – Money received and matched to bills

- Accounts record each **receipt** and **allocate** it to bills.
- Money not yet matched sits as the **unallocated balance**; **advance with client** is shown separately.
- **Credit notes, debit notes and deduction JVs** (P JV / NP JV) reduce or adjust the outstanding.
- **Module shows:** received today, this month, last 30 days, cumulative; biggest receipts.

## Step 8 – Retention released

- The client keeps back part of each bill as **retention**: interim, final and erection-final.
- Retention becomes claimable as RA consumption is done.
- **Red flag:** retention claimable but not claimed. Start a retention-release drive project by project.

## Step 9 – Project closed

- Locations are **physically closed** and villages closed; the final bill and final retention are claimed.
- **Red flags:**
  - Daily consumption drops to zero (slowdown).
  - Low share of LOC physically closed.

## Step 10 – Net investment

**Net investment** = money we have put into the project (cost, contractor payments, material) that is not yet back from the client. The aim is to bring it down every month. The module shows it by project and state, with its trend.

---

## Who sees what

| User | Sees | Can do |
|---|---|---|
| MD | Everything, all states | Approve rules, holds, write-offs; change thresholds |
| Directors | Everything | Ask owners for updates; escalate |
| Project HOD | Own projects | Update follow-up, site progress, survey/JMR, contractor bills |
| Follow-up owner | Own bills | Move stage, log each contact, set next date |
| Accounts | All receipts and bills | Allocate receipts, record CN / DN / JV |
| Internal audit | Everything, read only | Mark audit findings (e.g. contractor bill vs consumption) |

## Daily and weekly rhythm

- **Every morning:** each owner gets a list of their bills due for follow-up today, and red flags on their projects.
- **Every week (Tue/Fri review):** project-wise OS, stage movement since last week, receipts, retention, new red flags.
- **Every month:** Monthly Project Progress Report, net investment trend by project and state.

## The five promises of this module

1. No bill without an owner.
2. No bill in "Yet To Do" for more than a few days.
3. No contractor paid beyond ERP consumption without the MD's yes.
4. No retention left unclaimed once it is claimable.
5. Every number tallies with ERP / Power BI on the day of cut-over.
