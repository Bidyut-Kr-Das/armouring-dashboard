# Tender daily sync – Windows Task Scheduler

The Enquiry, Quotation, Contract and Logistics desks read the tender tables in the app's database. This task refreshes
them once a day (07:30 IST) from their sources: Smartsheet, the Google Sheets of `lib/tender/sync/sheets.config.json`,
supply history and SFG logistics, and last the costing attachment links (`npm run sync:tender -- costing`). Supply history and logistics are LAN-only, so the deployed app cannot run them; the
task runs on the same office machine as the Business Flow sync (`tools/flow-sync-task/README.md`: setup steps 1 to 3).

- Test once by hand: `powershell -NoProfile -ExecutionPolicy Bypass -File tools\tender-sync-task\run-tender-sync.ps1`,
  then read `tools\tender-sync-task\logs\tender-sync.log` (one START / END line per step, with its result).
- Register: `powershell -NoProfile -ExecutionPolicy Bypass -File tools\tender-sync-task\install-task.ps1`.
- `.env.local` on that machine needs, besides `DATABASE_URL`: `SMARTSHEET_API_TOKEN`, `SMARTSHEET_SHEET_ID` (or `TENDER_SMARTSHEET_*`, read first),
  `TENDER_GOOGLE_CLIENT_EMAIL`, `TENDER_GOOGLE_PRIVATE_KEY`, `SFG_DATA_API_URL`, `TENDER_EXECUTIVE_DATABASE_URL`.

Until the cut-over from laser-tender the task runs the four source steps only: no tender allocation and no recost of
unsent offers, which laser-tender still does (two allocators would hand the same docket to two people). At the
cut-over add `-Whole` to the task's arguments. The enquiry-mail check and the price-move job are not scheduled here
for the same reason: laser-tender's scheduler still runs both.

The `laser` step (`npm run sync:tender -- laser`, needs `TENDER_DATABASE_URL`) brings what laser-tender's own database holds and
no source sheet does: the Status, Allocated To (only where it is empty here: the app allocates by its own rule every 5 minutes, `lib/tender/allocation.ts`) and other fields people edit there, the assignees' phone numbers, costing
results, and its ERP logistics copy with the day's history. It adds and updates, never truncates. It stops by itself once
settings `tender_copy_disabled` is set at the cut-over.
