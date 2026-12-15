# KHG apps (Cable mfg unit new) – rules

Puja's briefs of 14-Dec-26 (Task 1 "rebuild the 8 apps", Task 2 "linked sheet updates, n8n sends, service account"),
with her later answers the same day. Status: Step 0 done (inventory, docs/khg-sheet-map.md); building waits for her OK.
Work goes on branch `khg-apps-live`, one commit per app; nothing of it goes to main or is deployed until she approves
each app. These rules are binding on the code (server side, not only the UI).

## 1. Who may do what

- **MD = Deepak Goel, login `deepak@laserpowerinfra.com`.** Role admin is shared by several logins, so every MD-only
  action is checked on the server by this email (one constant), never by `role === "admin"`.
- **The MD check is made twice (Puja 14-Dec-26: "via n8n workflows connected"):** the website checks the signed-in
  email before it writes any MD decision, and every connected n8n workflow that sends (cg-new-mail, cg-rfq-reminder,
  cg-query-reply, cg-rfq-quotations, whatsapp-send) checks again that the approval came from
  `deepak@laserpowerinfra.com` – the site sends `approvedBy` (the MD's email) and the action id with each call, and
  the decision cell / change log row must show the same – and sends nothing otherwise. A decision typed straight into
  the sheet by anyone else is not an MD approval. Changes to the n8n workflows are made only with Puja's OK, per
  workflow; the GMD / Ceebuild workflows are never touched.
- **MD-only actions:** Approve / Send / Redraft / Hold / No further reminder / Drop (Pending Items M, N, and L when
  sending), ticking the MD Checklist, the call-list Stop switch (CALLLIST Control), "Send approved now". The API
  refuses them for any other user.
- **Logins kept to one page (view only, change nothing anywhere):**
  - role `cards` – Kharagpur and Poly Park production cards, view and download (Jayanta Ghosh).
  - role `capgoods` – Capital goods purchase page only (Avirup `purchase3@laserpowerinfra.com`, Arpan
    `sales@uicwires.com`). Access only; no UIC data comes into the app.
- Sign-in for these is "Continue with Google"; no password is made or sent by mail or WhatsApp.

## 2. The website never sends

- Buttons only write decision cells, with the exact text the apps write (no renaming). n8n does all sending.
- Only the MD sees "Send approved now": it lists exactly the Pending rows marked SEND by the MD, shows the channel
  (col L) and the draft, and needs the MD to type SEND. The server then calls the n8n webhooks
  (`cg-new-mail`, `cg-rfq-reminder`, `cg-query-reply`, `cg-rfq-quotations`, `whatsapp-send`) with header
  `x-api-key` and `approvedBy` = the MD's email; n8n refuses the call unless it is the MD's (section 1).
- **Send is blocked (server side, nothing called) if:** the draft still has `[MD INPUT]`; the channel is not the
  MD's choice; Control "Call list switch" = Stopped; for WhatsApp: WhatsApp-live is not Yes, outside 10:00–18:59 IST,
  the vendor already got one today, the daily cap (20 → 50 → 100) is reached, or the vendor has replied.
- Email addresses are sent exactly as stored (no lower-casing, no dot removal). IndiaMART call-forward numbers
  (080… / 079… virtual numbers) are refused.
- Status after a send is set only from n8n's result (L5), never assumed. Mail Log is written by n8n only (L8).
- WhatsApp text is English only. Staff messages only 9:00–19:00, Mon–Sat. Nothing is sent from a scheduled job.

## 3. Sheets

- Allow-list (the API refuses any other id or tab): CAPGOODS 1P3jGiGkRa4I_MLQy1l4OEd8cq5tOSa3tdZywUzscdD0,
  CALLLIST 174Ba3ki1kPju6G8zBIA8-RZ122hPlJAaRmjjsZFPN2I, MASTER 1Z4slaGeYNXHO0glHS5lZZvkIzJuZLKemWgB5myIfvPo,
  CCVBLDG 1fH7tO6RNUlNsraVkMd5z3sPUEh-LzeY8e6n9QQYLDN8, EXTRUDER 1RJXMlI7NsO7Out5jFXDyEMMPJdDrGHeXm0ETG6DIkPI,
  LANDFILL 1U_iSHSeLGB8F7cBdZ1k80p_9jenkPCBv91ea55My64o, WALL 1NgEAbIgtXvXDNQ4e_A6eegPMLV5Ryb3gT8ZscOz8FoQ,
  CAGES 1gdGL6EyRxwMEH_vsffEFro1eByzE4yZP82EWYyXzI34, LINTUCIV 1TWv282SHUIrbRtLKLhG3CMEzEt14qGH4bKHFCWTU2lI,
  LINTUBOQ 1chnAnSd2vqUUJlolHmkQkEu3INlDRmTPrXd6pNu1T2Q. Tabs: only those the apps use (docs/khg-sheet-map.md).
- Column headers come from docs/khg-sheet-map.md, never guessed column letters. Tab names keep the en dash
  ("App – …").
- No new sheets or trackers are made. Change log for CAPGOODS: 'App – Change Log'; other sheets use their own
  log / Meeting Updates tab, else CAPGOODS 'App – Change Log' with the sheet name.
- Credentials only in env (names in .env.example, empty): `GOOGLE_SERVICE_ACCOUNT_JSON` (or the existing
  `GOOGLE_SERVICE_ACCOUNT_EMAIL` / `_KEY`), `N8N_BASE_URL`, `N8N_WEBHOOK_KEY`, `ANTHROPIC_API_KEY` (optional),
  `TEST_CAPGOODS_ID`. Never in code, git, a sheet or a log. A missing one disables its feature: "Not configured".
- Reads live, cached at most 30 s; khg:sync is only the fallback ("Showing snapshot of <time>").

## 4. Every write

- **One action = one write-set:** all linked writes, or none. Read every target first, write, and on any failure
  restore the values already written; one result to the page.
- **Before each update re-read the row;** if it changed since the page loaded refuse: "Changed by someone else –
  reload".
- **Rows found by KEY, never by row number:** Gmail thread id (RFQ vendors, mail log, quotations, pending, call log),
  pending P##, checklist G## / R##, activity id (G3-01, LF13 …), requirement name, cage letter.
- **No duplicates, under any circumstances** (Puja 14-Dec-26): every follow-up write updates the row with its key;
  a row is appended only after a fresh read shows the key absent; the same action id twice writes nothing; new ids
  are the next free number (never "count + 1").
- Every write is logged: time IST, user, sheet, tab, row key, field, old, new, action id.

## 5. Link rules (lib/khg/links.ts)

| Rule | Trigger → follow-up writes |
|---|---|
| L1 | New MD request → new Pending row (next P##) and new MD Checklist row (next G##, Part "Given by MD", Item text, Note "tracked as Pending P##") |
| L2 | Pending status → Sent / Reminder sent / Done / Dropped → every Checklist row naming that P##: G row Note "Sent dd-Mon" / "Done" / "Dropped"; R row Ticked = Yes with the same note |
| L3 | MD decision set → only the decision cell + log. NO FURTHER REMINDER or DROPPED → status Dropped too |
| L4 | RFQ vendor status "Answered – reply sent" → the matching "Vendor asked us" Pending row (same thread id) → Sent |
| L5 | Reminder confirmed by n8n → RFQ Vendors "Last reminder sent" = date per thread, Pending status = Reminder sent |
| L6 | Requirement plant/site edit → App – Requirement Site (name, site, time, user); every requirement has one; "Not set" in red |
| L7 | RFQ list on Home built from the data (Requirement Site + Mail Log mail types), not a hard-coded map |
| L8 | Mail Log written by n8n only |
| L9 | Call result → CALLLIST 'Call Log' row (day, time, company, RFQ, phone, result, by); n8n copies it to the master at 9 AM |
| L10 | Control switch / wait rule / WhatsApp live → MD only, plus a row in CAPGOODS 'App – Alerts' (old, new, user) |
| L11 | Lintu shed rows G3-01, G3-02, G4-02 and every crane row live in MASTER; those pages edit MASTER directly, no copies |
| L12 | Status → Completed needs an Actual finish date (refused without it) |
| L13 | Approved meeting update → activity "Last meeting update" and the Meeting Updates row → Approved; unapproved never reach the activity |
| L14 | Computed, never typed: Delay status, Days late, RAG, Overdue, Gate summary, % complete. Overdue if planned finish or next-action-due < today and not Completed; Days late from that date; done after target keeps Days late = done − target |
| L15 | Land filling daily entry: no future date; Amount = Qty × Rate + Freight; flag if entry date ≠ evidence scan date |
| L16 | Cage State = Handed over only when all its stages are Done |

## 6. Porting the apps

- Same look, screens, tabs, buttons and wording as each app (reference/khg-apps/*.html, not in git); app CSS scoped
  under a wrapper class; dashboard sidebar kept; mobile first (390 px and 1366 px checked side by side).
- Links to other claude.ai apps point to the dashboard pages instead. On-screen text in English.
- AI ("Find suitable vendors") stays hidden until Puja approves; never the Fable model; hidden without the key.
- Tests write only to the TEST_CAPGOODS_ID copy, never a live sheet; n8n webhooks are mocked; every rule L1–L16
  once, a failed second write rolls back the first, every send block returns an error and calls nothing.

## 7. Open points (14-Dec-26, waiting for Puja)

1. Service account must be Editor on CAPGOODS, CALLLIST, EXTRUDER before any write; LANDFILL, LINTUCIV, LINTUBOQ
   not shared yet.
2. Decision text: the app writes "SEND – confirmed by MD <time> – <choice>", "APPROVED – by MD <time> (not sent
   yet)" …; Task 2 L3 lists short values. Proposed: keep the app's text.
3. CALLLIST Control has no wait-rule / WhatsApp-live cells (only switch, changed on, changed by, trial wait).
4. Extruder app: writes dates as yyyy-mm-dd (sheet uses d-Mon-yy), new note ids can repeat, writes by row number –
   proposed fixes as in section 4.
5. Typed-in content (questions for Deepak ji, cage handover dates, Lintu KPIs) goes stale if ported as is.
6. Links to apps not in the zip: rough layout rev 2, full crane RFQ.
