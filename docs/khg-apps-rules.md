# KHG apps (Cable mfg unit new) – rules

Puja's briefs of 14-Dec-26 (Task 1 "rebuild the 8 apps", Task 2 "linked sheet updates, n8n sends, service account"),
with her later answers the same day. Status (15-Dec-26): Task 1 built on branch `khg-apps-live`, one commit per app – the
8 apps in their own look, READ ONLY (live read of the sheets, cached 30 s; every write / approve / send control shown
but switched off; AI search hidden) – and merged to main on Puja's word ("push in main once done", 15-Dec-26). Task 2
(started on Puja's word, 15-Dec-26) is in progress; its write side was merged to main on Puja's word ("and push to main", 15-Dec-26): the writes of Capital goods
(L2–L4, L6, L10), Call list (L9) and Extruder (L12, L14) are built and were tested against a fake sheet only before the merge – no live write had been proven and nothing
had been clicked in a browser; on the live site the buttons write the live sheets wherever the service account is set. Not built: every send (n8n – waits for her OK per workflow), AI, and
L1 / L11 / L13 / L15 / L16 (the source apps have no control for them; L1 has a tested planner nothing calls). Until
Puja rules otherwise, an L2 follow-up by a user who is not the MD writes the checklist note only, never the MD's tick.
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

- Allow-list (the API refuses any other id or tab): CAPGOODS 1LWcP7_0QCSUl6i8ufg_iBpVX_yiNU7BBi9D0jWKYQ2Q,
  CALLLIST 1-4_9qiWp5YVPXW5NUWJ3vpCeIt4SXU6G8fwrAGnhzPI, MASTER 14Z7OlHB8lFNSLZ7G2kxRwZWnU4UVGUuzPI5Jq7aNQNc,
  CCVBLDG 1Sceal6xrvf5iAxWeMABHtQE-148lOqaXclgKABVIYnQ, EXTRUDER 1e6Ujd9VEtYZe2bL2g5vk6uVlg3N98HppHhPc9_7fBE0,
  LANDFILL 1yH8hWjz0Ivtwo5aZDVc19tX5PWJOQvIhJQAjHAI76bk, WALL 144DJTyNPOiCu9c0owxf8amMTQAgtkSdFybHtj_ByMec,
  CAGES 1jYCjXSt4IK0Fl7y_MZLNZVOTp1kvZFQx18VZNzizRHo, LINTUCIV 1KZPmSOR2HDpsBgg5g2ZKyTEQSJABdnWnjxpzj0v8eKg,
  LINTUBOQ 1PgpgUk_c5VWr6d7yWUXXXQXqkssJAhz54mVAJAliDuo. Tabs: only those the apps use (docs/khg-sheet-map.md).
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

## 7. Exact look per app (Task 1 add-on, Puja 14-Dec-26: "must match, not similar")

- Each app's `<style>` block is copied as it is, scoped under a wrapper class (`.khg-capital`, `.khg-calllist`,
  `.khg-shed`, `.khg-shed-discussion`, `.khg-extruder`, `.khg-landfill`, `.khg-lintu`, `.khg-cages`). Never converted
  to the dashboard theme (app/v3.css), Tailwind colours or shadcn defaults.
- **Exception, Capital goods purchase (user, 15-Dec-26):** restyled to the dashboard design system (app/v3.css tokens,
  dashboard font, soft-tint badges, small figures, tab row at the top instead of the bottom nav); markup, structure and
  layout unchanged; no second header under the page title. The page's Pending items, Items and Vendors tabs are
  left out (the app's own screens). `components/khg/apps/capital-goods/style.css` header says what changed.
  Its badges are the shared `Badge` (`components/ui/badge.tsx`; user, 25-Dec-26).
- **Light mode only** on every KHG page (the MD finds dark screens hard to read): the first value of each
  `light-dark(...)` pair; no `color-scheme: dark`.
- Each app's own Google Font with the same weights. Emoji icons, tile and chip colours, left-border accents,
  radius (cards 12–14 px, chips 20 px) and the mobile bottom nav exactly as in the source.

| App | Font | Colours |
|---|---|---|
| Capital goods purchase | Geist 400/500/700 | --bg #f2f4f7, --card #fff, --ink #0b0b0c, --mute #5b5f66, --line #d3d5d9, --acc #ff4f00, --ok #0a7a45, --warn #b3261e |
| Vendor call list | Geist | --bg #f2f4f7, --card #fff, --ink #0b0b0c, --mute #5b5f66, --line #d3d5d9, --acc #ff4f00, --ok #1f8a4c, --warn #c77700; error text #b42318; KPI tile border #9aa6b2, tags #eef0f3, grey button #e6e8ec |
| Shed A/B/C full layout, Layout discussion | Red Hat Display 600/700 (headings), Red Hat Text 400/500/600 | --bg #f4f6fb, --panel #fff, --ink #0e1530, --mute #4f5872, --line #d6dbe8, --band #0b1f4b, --acc #e0115f, --ok #0f6e56 / soft #e3f4ee, --wait #8a5a00 / soft #fbf1dc, accent soft #fde7ef |
| Extruder assembly | Figtree 400/600/800 | --bg #ffffff, --card #f6f7f9, --ink #111418, --mute #5b6470, --line #e3e6ea, --blue #0a5cff, --red #e6261f, --amb #ffb400, --grn #00a05a |
| Land filling and barricading | Geist | --bg #f2f4f7, --card #fff, --ink #0b0b0c, --mute #5b5f66, --line #d3d5d9, --acc #ff4f00, --ok #0a7a45, --bad #b3261e, --amb #b37400; also #8d6e3f, #455a64, #2a6fdb |
| Lintu shed, Drum storage cages | Manrope 400/600/700/800 | --bg #f4f5f7, --card #fff, --ink #101418, --mute #5b6168, --line #d5d8dc, --acc #1f5fbf, --ok #0a7a45, --bad #c0261c, --amb #f2c14e; also #b35c00, #8e44ad, #455a64 |

Per app details:
- **Capital goods:** RFQ tiles China #c62828, EOT cranes #e37400, Extruder installers #455a64, Geared motor #2f6fd6,
  Spooler #8a3ffc, Caterpillar + Portal #0f9d8a, HV test AC #b71c1c, HV test VLF #880e4f, any new RFQ #5b6b7a.
  Region, contact, status and quote badges: the shared `Badge` on its soft tones (user, 25-Dec-26; the source had solid
  colours). Reminder bar
  #e8a33d. KPI hot border --acc. Pending cards rotate through the source's PCOL list; closed pending cards grey
  #9e9e9e + grayscale.
- **Shed drawings (SVG fill / stroke):** Machine #cfe0ff / #2f5bd3; Store / WIP #eceef3 / #4f5872; CCV line
  #fde7ef / #e0115f; Suggested #e3f4ee / #0f6e56 dashed; To decide #e0115f at 12 % fill, dashed #e0115f; Drum
  handling (portals, rails) #fff2d6 / #8a5a00; Gate #8a5a00, new gate dashed #8a5a00; selected / hover block stroke
  #e0115f.
- **Extruder:** status tags Completed --grn, In progress --blue, Blocked --red, Waiting (gate check) bg #fff1c7 text
  #5a4300 border #ffd66b, Warn --red, Verified #00a05a, Note --amb text #2b1d00; selected gate button --blue, white
  text.
- **Land filling:** chips ok --ok, bad --bad, amber #f2c14e (black text), grey #dfe2e6; selected segment --ink,
  white text.
- **Lintu / Cages:** chips ok --ok, bad --bad, amber --amb (black text), blue --acc, default #e8eaed; late tile
  background #fdecea; empty stage step #dfe2e6.

**Check (Task 1 Step 4):** for every page, open the reference HTML and the new page with Playwright and compare
`getComputedStyle` of body background, card background, heading font, accent button, one chip of each status and one
tile of each RFQ / legend colour. Every value must equal the source; mismatches are fixed before the page is shown.

## 8. Open points (14-Dec-26, waiting for Puja)

1. Service account must be Editor on CAPGOODS, CALLLIST, EXTRUDER before any write; LANDFILL, LINTUCIV, LINTUBOQ
   not shared yet.
2. Decision text: the app writes "SEND – confirmed by MD <time> – <choice>", "APPROVED – by MD <time> (not sent
   yet)" …; Task 2 L3 lists short values. Proposed: keep the app's text.
3. CALLLIST Control has no wait-rule / WhatsApp-live cells (only switch, changed on, changed by, trial wait).
4. Extruder app: writes dates as yyyy-mm-dd (sheet uses d-Mon-yy), new note ids can repeat, writes by row number –
   proposed fixes as in section 4.
5. Typed-in content (questions for Deepak ji, cage handover dates, Lintu KPIs) goes stale if ported as is.
6. Links to apps not in the zip: rough layout rev 2, full crane RFQ.
7. Tables inside the apps (compare heat map, saved calls, all blocks …) vs the project rule "every data table is the
   shared table" (CLAUDE.md). Proposed: the shared table, styled with the app's exact colours and fonts under the
   wrapper class, so the look matches and search / filters / export stay; or an exception for these 8 pages.

## Purchase manager and server search (MD, 17-Dec-26)

- The Capital goods app follows the claude.ai app of 17-Dec-26: Purchase manager page (Waiting for your Yes, Missed +
  misses log, Prompts for AI, New vendors added, New requirement, Questions answered, runs), cards Geared Motor 15 HP,
  Precast Boundary Wall and PEB Shed (lean-to), card aliases, expected price, the China item-wise split, Close card /
  Reopen and new-requirement cards. It reads CAPGOODS 'App – Manager Runs', 'App – Our Replies', 'App – New
  Requirements', 'App – Misses Log', 'App – Closed Cards' and 'App – Expected Price'.
- MD-only writes (lib/khg/links-manager.ts): his answer on a manager row (col "MD answer / status"), a prompt run or
  cancelled, a new requirement row, a card closed or reopened. The manager acts on them at its next run; nothing is sent.
- Automatic vendor search (MD, 17-Dec-26: "in the backend, not in the app; keywords map it; I get only the result"):
  app/api/jobs/khg-search, Vercel Cron every hour 9:45 AM – 5:45 PM IST (vercel.json, UTC "15 4-12 * * *"). It searches
  every open new requirement whose vendor list is under 10 vendors (prompt built in lib/khg/search-plan.ts) and every
  open "Prompt for any AI" row the manager wrote; the vendor tabs come from the tabs a prompt names, else the item
  master's keywords, and their companies go with the prompt so the answer skips them. At most KHG_SEARCH_MAX_PER_RUN
  (default 2) per call; each item once; the call list Stop switch stops it. Claude with web search (KHG_SEARCH_MODEL,
  default claude-sonnet-5-5, never Fable; key KHG_ANTHROPIC_API_KEY, else CLAUDE_API_KEY, else ANTHROPIC_API_KEY). Each
  answer is saved as a 'App – Manager Runs' row (run "Website AI search") and the prompt row is marked run. The app shows
  only "Vendor search results"; no prompt text or search button is on any page. No vendor tab is written by the job and
  nothing is sent to any vendor: the manager checks the sources and merges.

## New vendors table and the MD's Use / Don't use (MD, 17-Dec-26)

- Purchase manager, tile "New vendors": ONE shared table (`khg-new-vendors`, lib/tables/defs-khg-live.ts, rows from
  lib/khg/new-vendors.ts). It holds every vendor the backend auto search found (read back from the result's Markdown
  table in 'App – Manager Runs') and every vendor entered in a vendor tab in the last 14 days. Category is a column, not
  a heading per tab. "Date of search / entry" is the day the search found it or the day it was entered.
- The searches run only on the backend, for every card, whatever its status (MD 17-Dec-26: "the MD has no role in the
  search"). The MD's only step: Use or Don't use on a found vendor, saved in CAPGOODS 'App – Search Vendor Decisions'
  (Company + Search key; MD only; a stale value is refused). The manager takes only the "Use" vendors forward.
- "Existing vendor?": a vendor whose name matches one of our ERP purchase parties in the PURCHASE sheet (Project
  Purchase Execution Tracking – Power BI Data, tab "ONE PAGER - Party", read only) is marked "Existing vendor" with the
  ERP party and code. Matching ignores case, punctuation, "M/s", "Pvt", "Ltd", "Limited", "India"; a partial match needs
  at least two words and 8 letters. That tab is a Power BI snapshot (9-Dec-26) of project purchase parties only.

## The website works on copies (MD, 18-Dec-26)

- "What the Claude app does is copied into the website; what we do on the website must not show on the Claude side."
- lib/khg/live.ts KHG_SHEETS now holds COPIES of the 10 Cable mfg unit new sheets (made 18-Dec-26, owned by
  deepak@, shared only with puja.agarwal@ for n8n and the website's service account; protections removed in the copies
  only). The Claude-side chat apps, the Claude purchase manager runs and every n8n workflow keep the ORIGINALS.
- n8n "KHG dashboard copies – one-way refresh" (ZgoufvtbDSEqIGaL) copies every tab of each changed original into its
  copy at :00/:15/:30/:45 (formulas and dates kept, new tabs added). It never writes an original. Tabs named
  "Dashboard – …" exist only in the copies and are never touched by it.
- Every website write-set goes to its copy as before, and is also kept in CAPGOODS copy 'Dashboard – Journal'; the
  website's change log is 'Dashboard – Change Log'. GET /api/jobs/khg-replay (Vercel Cron at :05/:20/:35/:50) applies
  the journal again after each refresh (lib/khg/replay.ts), so website changes stay on the website. Between a refresh
  and its replay (up to 5 minutes) a website change can briefly show as before.
- The website sends nothing: its Yes / Send / Use presses are recorded in the copies only (MD 18-Dec-26 "record only").
- Original -> copy IDs: CAPGOODS 1P3jGiGk… -> 1LWcP7_0…, CALLLIST 174Ba3ki… -> 1-4_9qiW…, MASTER 1Z4slaGe… -> 14Z7OlHB…,
  CCVBLDG 1fH7tO6R… -> 1Sceal6x…, EXTRUDER 1RJXMlI7… -> 1e6Ujd9V…, LANDFILL 1U_iSHSe… -> 1yH8hWjz…, WALL 1NgEAbIg… ->
  144DJTyN…, CAGES 1gdGL6Ey… -> 1jYCjXSt…, LINTUCIV 1TWv282S… -> 1KZPmSOR…, LINTUBOQ 1chnAnSd… -> 1PgpgUk_….
