# Distribution Projects Module – 03 Developer Guide

**Version:** v1, 14-Dec-2026 · **For:** Asmita Mallick, Bidyut Das
**App:** Businessflow Dashboard – https://armouring-dashboard-v1.vercel.app/

Read 01 Project Context and 02 Business Workflow first. Anything written **"to confirm"** is not decided: show it as "to confirm" in the app and never put a guessed number in its place (same convention as the Club & Run rules).

---

## 1. Ground rules for this build

1. **Same app, same theme.** Build inside the existing app (Next.js on Vercel, Prisma data layer, theme colour `#1e3a8a`). Do not change or downgrade the existing theme or the Club & Run screens.
2. **Same login and roles.** Reuse `/login` and the existing role check. Add the roles in section 6.
3. **ERP is master.** Figures come from ERP (Lighthouse) or the Power BI dataset built on it; the module adds only follow-up, ownership, logs and flags. Never overwrite a source figure by hand. A doubtful figure is marked "to confirm", not changed.
4. **Every change is logged** (who, when, old value, new value), as in `club_changes`.
5. **Rules live in a rules table**, not in code: code, rule text, condition JSON, what to do on failure, given on, status. Use codes `DP-x-nn`. Same shape as the CR rules (`list_rules`).
6. **No saved filters.** Every page opens on "All projects"; filters are chosen by the user and shown on screen.
7. **Mobile friendly.** Owners will update follow-up from site on a phone.

## 2. Routes (proposed)

| Route | Screen | From Power BI page |
|---|---|---|
| `/dist` | Overview: tiles (Actual OS, bill-wise OS, retention, net investment, received last 30 days, red flags count), OS by state and category | 1, 17 |
| `/dist/followup` | Bill-wise follow-up board: one row per open bill, owner, stage, days open, next date; Kanban by stage | 1 |
| `/dist/bill/[billNo]` | One bill: details, allocation, CN/DN, full follow-up log, add contact, move stage | new |
| `/dist/received` | Receipts: day-wise, month-wise, by client and project | 2 |
| `/dist/progress` | Site progress qty and value: LOC/JMC status, daily consumption, LOC physically closed | 3, 4 |
| `/dist/material` | BOQ → ordered → issued → consumed; issue control; idle store stock | 5, 7, 13 |
| `/dist/funds` | Fund allocation details by advice | 6 |
| `/dist/contractors` | Contractor-wise: bills, paid, OS, fund requirement; bill vs ERP consumption; without-material contractors | 8, 9, 11, 16, 18 |
| `/dist/retention` | RA bill vs retention claim; retention receivable by type | 10 |
| `/dist/pv` | Price variation: PV sale base, PV calculated, DN/CN raised | 12 |
| `/dist/tanks` | Overhead tank project (RWSS): cost, sale, profit per tank | 14 |
| `/dist/survey` | JMR done but survey not done; locations without HOD | 15 |
| `/dist/flags` | All open red flags, by owner, with age | new |
| `/dist/rules` | Rules DP-x-nn (MD edits; others read) | new |

## 3. Data model (Prisma, proposed table names)

| Table | Key fields |
|---|---|
| `dist_project` | id, name, state, category, client, loaValue, hodUserId, status |
| `dist_location` | id, projectId, locCode, village, surveyDone, jmrDone, physicallyClosed, supervisorUserId |
| `dist_boq_item` | id, projectId, itemCode, item, boqQty, unit, saleRate |
| `dist_po_line` | id, projectId, itemCode, orderedQty, poNo, poDate |
| `dist_issue` | id, projectId, itemCode, issuedQty, issueValue, date (from ERP) |
| `dist_consumption` | id, projectId, contractorId, itemCode, consumedQty, date (from ERP) |
| `dist_bill` | billNo (PK), projectId, billDate, partyBillNo, type (Supply / Erection / RA / PV / Final), amount, allocated, balance, followupStage, ownerUserId, nextActionDate, lastContactAt |
| `dist_followup_log` | id, billNo, at, byUserId, contactPerson, mode (visit / call / mail / letter), note, stageFrom, stageTo, nextAction, nextDate |
| `dist_receipt` | id, projectId, client, date, amount, refNo |
| `dist_allocation` | id, receiptId, billNo, amount |
| `dist_note` | id, billNo, kind (CN / DN / PV-CN / PV-DN), amount, date |
| `dist_jv` | id, projectId, kind (P JV / NP JV), amount, date |
| `dist_retention` | id, billNo, kind (Interim / Final / Erection-Final), amount, claimableFrom, claimedOn, releasedOn |
| `dist_contractor` | id, name, withMaterial (bool) |
| `dist_contractor_bill` | id, contractorId, projectId, billNo, date, itemCode, qty, amount |
| `dist_contractor_payment` | id, contractorId, projectId, date, amount, onHold, holdReason |
| `dist_fund_allocation` | id, adviceNo, projectId, amount, running/closed |
| `dist_flag` | id, ruleCode, projectId, refKey, message, raisedAt, ownerUserId, status (open / done / waived), closedBy, closedAt |
| `dist_rule` | code, topic, rule, condition (JSON), onFail, givenOn, status, replacedBy |
| `dist_change` | id, at, by, table, key, field, oldValue, newValue |
| `dist_sync_run` | id, source, table, at, rows, ok |

## 4. Formulas (to confirm against the Power BI measures before go-live)

| Measure | Formula (proposed) |
|---|---|
| Bill balance | `amount − allocated − CN + DN` (to confirm how JVs enter) |
| Bill-wise OS | Σ bill balance (> 0) |
| Actual OS | Bill-wise OS + retention receivable − unallocated balance − advance with client (**to confirm** – must reproduce 980.44 Cr for 30-Oct) |
| Days open | today − billDate |
| Balance to bill | LOA value − total billed |
| Retention claimable | per RA consumption rule (**to confirm**) |
| Value-add % | (sale − cost) ÷ cost × 100; if sale rate missing show "rate missing", not −100% |
| Contractor gap | contractor billed qty − ERP consumed qty (item-wise) |
| Contractor excess paid | paid − bills received (when > 0) |
| Net investment | **to confirm** – must reproduce 965.28 Cr for 30-Oct |

**Tally test:** for the 30-Oct-26 data cut, each headline in 01 Project Context section 3 must match exactly. Then switch to live data.

## 5. Rules (first set, DP codes) – MD to approve

| Code | Rule | On fail |
|---|---|---|
| DP-A-01 | Every open bill has an owner | flag to HOD |
| DP-A-02 | A bill in "Followup Yet To Do" for more than **to confirm** days | flag to owner, then HOD, then MD |
| DP-A-03 | A bill with no stage change for more than **to confirm** days | flag to owner |
| DP-A-04 | Bill older than **to confirm** (proposed 365) days | flag to MD list |
| DP-A-05 | Party bill no is blank or "NOT MENTIONED" | flag to owner |
| DP-A-06 | Stage moves only forward, one step at a time, unless MD | deny write |
| DP-A-07 | Moving a stage needs a follow-up log entry | deny write |
| DP-B-01 | Contractor billed qty > ERP consumed qty (any item) | flag + **hold payment (to confirm)**; ask MD |
| DP-B-02 | Contractor paid > billed | flag; fund requirement for him shows 0 |
| DP-C-01 | Retention claimable and not claimed | flag to owner |
| DP-C-02 | PV due (metal price moved) and PV DN/CN not raised | flag to owner (rule to confirm) |
| DP-D-01 | Cost booked, sale not booked (value-add −100%) | flag: push RA billing |
| DP-D-02 | JMR done, survey not done | flag to HOD |
| DP-D-03 | Location without HOD / supervisor | flag to project head |
| DP-D-04 | Issue value > survey BOQ value | flag to HOD + audit |
| DP-D-05 | Project daily consumption zero for 3 days (to confirm) | flag to HOD |
| DP-E-01 | Any total negative or a % outside a sane range | do not show the number; show "data check" and log |

Escalation chain per flag (owner → HOD → director → MD) and hours are **to confirm** by the MD.

## 6. Roles and permissions

| Role | Read | Write |
|---|---|---|
| MD | all | rules, thresholds, waive flag, payment hold/release, owner change |
| Director | all | owner change, escalate |
| HOD | own projects | site fields, follow-up on own bills, contractor bill entry |
| Follow-up owner | own bills | stage, follow-up log, next date |
| Accounts | all bills and receipts | allocation, CN/DN, JV |
| Audit | all | audit remark on flags |

## 7. Integrations

- **ERP (Lighthouse) / Power BI dataset:** read bills, receipts, allocations, notes, JVs, issue, consumption, POs, contractor bills and payments. Sync twice a day (to confirm; Club & Run uses 11:47 and 16:47 IST). Log each sync in `dist_sync_run`. Show "data as of …" on every page, and a warning when data is older than 18 h (same as Club & Run).
- **Gmail:** a follow-up mail sent from the bill page is stored in the follow-up log (the MD sees emails as the thread that clears gaps between stages). Copy email IDs only from the Email ID Master.
- **WhatsApp:** daily owner reminders and escalations through the existing n8n / Urgent WhatsApp route (to confirm).
- **Rest of the business flow:** link each EPC project's material needs to cable/conductor production orders (e.g. UHBVN RDSS Haryana ACSR orders made at Kharagpur), and to cost centres (purchase, logistics, raw material, consumables).
- **Assistant ("Ask"):** every screen and number must be answerable by the in-app assistant (right-click "ask about this").

## 8. Build phases

| Phase | Scope | Done when |
|---|---|---|
| P0 | Read-only copy of the 18 Power BI pages on `/dist/*`, no saved filters, data faults fixed | 30-Oct cut tallies exactly; MD review |
| P1 | Follow-up board, bill page, owner + stage + log, daily reminder | every open bill has an owner; "Yet To Do" falling week on week |
| P2 | Rules table + flags page + escalation | all DP rules running; flags list matches a manual check |
| P3 | Contractor payment control (bill vs consumption, hold with MD approval) | no payment released past a DP-B-01 flag without MD |
| P4 | Links to production / dispatch / cost centre; assistant | one project traced from LOA to payment on screen |

## 9. Acceptance checks (before each phase goes live)

1. Headline tiles tally with ERP / Power BI for the same date.
2. No page opens with a hidden filter.
3. No negative total or impossible % on screen.
4. Every write appears in `dist_change` with old and new value.
5. A role cannot see or change what section 6 does not allow.
6. Works on a phone (follow-up entry in under one minute).
7. Existing Club & Run screens unchanged.

## 10. What to send back to the MD

- Answers to the open points in 01 Project Context, section 8.
- Your build plan with dates for P0 and P1.
- The P0 tally sheet (your numbers vs the 30-Oct review, line by line).
