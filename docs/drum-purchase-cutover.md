# Drum purchase: orders, receipts and the move from the sheet

What was built from the drum purchase flow guide of 23 Dec 2026 (it extends `docs/club-and-run-drum-purchase-developer-guide.md`), how the move from the sheet to the app is run, and where the build differs from the guide. The guide itself is not kept in this repository.

## Build status (24 Dec 2026)

| Guide step | State | Where |
|---|---|---|
| 0. Fixes: system indents save, leggings and gutka in PO tracking, leggings matched by size | Built | `prisma/migrations/20261223130000_drum_req_source_auto`, `lib/drum-purchase/flange.ts`, `po.ts`, `auto.ts` |
| 1. Orders to place, order tracker, requisition stages, raise requisition | Built | `lib/drum-purchase/orders*.ts`, `app/purchase/packing-material/drum`, `app/[plant]/drum-purchase/requisitions` |
| 2. Receipts, GRN matching, board balance | Built | `lib/drum-purchase/receipts.ts`; the acceptance check is `tests/drum-purchase/journey.test.ts` |
| 3. Cutover | Script built; the cutover itself is not run | `scripts/drum-purchase-cutover.ts`, `lib/drum-purchase/cutover.ts`, `cutover-run.ts` |
| 4. Inner leggings, tie rods and plates | Built; system indents for them stay off until the drum BOM is confirmed (Masters > Settings) | `lib/drum-purchase/data.ts` |
| 5. Outer leggings | Tab built; every line that asks for outer leggings is provisional (see below) | `lib/drum-purchase/outer.ts`, `order-drums.ts` |
| 6. Vendor rates, daily list | Built | Masters > Vendor rates; `lib/drum-purchase/daily-list.ts` |

## The move from the sheet to the app

There is no two-way sync. Until the cutover the sheet is the record; from the cutover the app is. The sheets are read with the app's service account and never written.

```
npm run cutover:drum-purchase                        dry run: lists what the cutover would do, writes nothing
npm run cutover:drum-purchase -- --out=list.json     the same, with the full lists in a file, to be agreed
npm run cutover:drum-purchase -- --apply             the cutover: requisitions and opening orders, in one transaction
npm run cutover:drum-purchase -- --apply --vendors   also the vendor details of the vendor tab
npm run cutover:drum-purchase -- --day=YYYY-MM-DD    the cutover day, when it is not today
```

Order of work:

1. Run the dry run and agree its lists: new requisitions, rows given another number, changed figures, opening orders, rows whose item is not matched, cells to confirm.
2. On the cutover evening run it with `--apply`. Running it again makes nothing twice.
3. Make the sheet view-only the same evening. New requisitions are raised only in the app from then on.
4. On Order tracker > PO awaited, fill in the vendor and the PO number of each opening order.
5. Keep the sheet for reference.

What the cutover does with a row of the requisition tab:

| Row | Result |
|---|---|
| Its number is free in the app | A requisition with the sheet's number |
| Its number is used twice in the sheet, or is another request in the app | The next free number; the sheet's number and row are kept as "Sheet no.", for example `477 (row 493)` |
| The app holds it already | Delivered, status and approval are brought up to the sheet. A legging the first import could not match gets its item |
| The app holds it and it is ordered or closed in the app | Left as the app has it, and listed |
| Status PENDING (ordered already) with quantity still to come | An opening order for that quantity: vendor "To fill", no PO number. GRNs dated up to the cutover day are in the sheet's delivered figure and are not counted again |
| Status blank (not ordered) | A requisition only; it shows in Orders to place |

The needed-by date (column J) is taken only when it is a real date, and only for a requisition still open. A date before the requisition's own date is listed to confirm.

The vendor tab: names, supplier codes, mail addresses and numbers go in with `--vendors`; a detail already typed in the app is not overwritten. A vendor that looks like one the app holds under a shorter name is not put in but listed, for a person to decide. The tab's rate cells mix plant, quantity and rate, so none is imported: the script lists them as written, and a person types each rate in Masters > Vendor rates.

## Where the build differs from the guide

- **Uploaded files go to Google Drive, not to the Blob store** (user, 24 Dec 2026). The invoice photo of an arrival is put in one Drive folder by the app's own Drive login (`lib/drum-purchase/invoice-photo.ts`; `DRUM_DRIVE_FOLDER_ID`, else the folder "Drum purchase invoice photos", made the first time). It is opened only through `/api/purchase/drum/invoice`, which checks Purchase access, so the folder is shared with nobody. The page makes the photo smaller before it is sent, and the route takes a file as a picture by its first bytes.
- **Opening orders do not need the purchase person's own file of open orders.** The sheet does not say with whom an order was placed, so each opening order comes in with the vendor "To fill"; one opening order per requisition.
- **Outer leggings.** The rows are the ERP's open contract lines with quantity not yet billed, both plants (a contract line carries no plant), whose flag asks for outer leggings or is not decided. "DI in hand, not billed" is shown as a fact. No expected DI date and no client hold is recorded anywhere yet, and the outer legging CFT per drum is not in the drum BOM, so "To arrange", "Covered" and "On hold – client" do not appear until those have a source; the CFT appears as soon as the drum BOM has an outer legging line for the drum. The sheet that gives the drum and the flag per contract + item is now read on every drum purchase sync.
- **The daily list** (not approved, not ordered, PO awaited, late) goes with the morning's escalation reminders (`GET /api/jobs/escalation-reminder`), through the same switch (Masters > Escalation matrix), to the app users named in Masters > Settings > "Daily list goes to". A day with nothing to list sends nothing.

## Waiting on an answer

- Outer legging CFT per drum size, and where the expected DI date and a client's hold are recorded.
- Whether the drum BOM quantities are still right; until then system indents are raised for flanges only.
- Delivery days per vendor; until then flanges use the default and other materials show "not known".
- Whether vendors written under two spellings are one vendor; until then they are kept separate.
