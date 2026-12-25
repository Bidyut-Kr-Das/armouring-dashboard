# Plan: card ZIPs saved in Google Drive

Status: planned on 25-Dec-26, nothing of it is built yet. Written so it can be done on another computer, without the chat.

## Why

Every press of "Download card N (ZIP)" prints all PDFs of that card again in headless Chrome inside the Vercel function.
Printing is about 80 % of the time and nearly all of the memory. A card version does not change after it is made, except
when it is confirmed (the review mark goes away), so each ZIP needs to be made once.

Result: a press on a saved card only reads one file from Drive, with no Chrome. Only the first one is slow.

## Already done (in the working tree, not committed)

- `lib/cards/pdf.ts` `printPages`: PDFs without accessibility tags, one at a time in one tab. About 5 times smaller files.
- `app/[plant]/cards/zip/route.ts`: prints the card HTML directly, no request to our own site for each card.
- Lint passed; the 29 test cards look the same as before on all 1,366 pages. **Still to run: type check and tests (step 0).**

## Step 0. Before you start

1. The changes are only on the computer they were made on. If the office computer is another one: commit there, push, and pull here.
2. Run the checks that were stopped:
   - `npx tsc --noEmit` (out of memory: set `NODE_OPTIONS=--max-old-space-size=4096`; errors inside `.next/types`: delete `.next` first)
   - `npx vitest run --maxWorkers=4`
3. Put these in `.env.local` (values from Vercel or whoever keeps them; never in git, this repository is public):
   - `GOOGLE_CREDENTIALS_JSON` and `GOOGLE_TOKEN_JSON`: the app's own Drive login, already used for HR files, Legal files and drum
     invoice photos. It sees only files it made itself, so the ZIPs stay private to that login.
   - `DATABASE_URL`, `AUTH_SECRET`, `CRON_SECRET` (any text of 16 or more characters locally)
   - `CHROME_PATH`: the local Chrome, for example `C:/Program Files/Google/Chrome/Application/chrome.exe`
4. Check in Vercel that `GOOGLE_CREDENTIALS_JSON`, `GOOGLE_TOKEN_JSON` and `CRON_SECRET` are set for Production.

## Step 1. Find a file by name in Drive

`lib/drive/oauth-drive.ts` already has `folderNamed`, `putInFolder` and `fileStream`. Add only one function:
`fileNamed(folderId, name)`: the id of the oldest file of that name in the folder that is not in the bin, or null.
Escape `'` and `\` in the name as `folderNamed` does.

## Step 2. Make or read one card's ZIP

New file `lib/cards/saved-zip.ts`:

- Move the list of files and the printing out of `app/[plant]/cards/zip/route.ts` into `makeCardZip(plant, issueId, cardNo)`, unchanged.
- One Drive folder, "Production card ZIPs" (`folderNamed`; keep its id in memory as `lib/drum-purchase/invoice-photo.ts` does).
- One file per card, named by `zipKey(plant, issueId, review, cardNo)`, for example `kgp-27-review-card4.zip`. The number is the
  issue's database id. A confirmed issue has another name (`issued` in place of `review`), so it is made again by itself.
- Take `review` from the same read as the card data, so a confirm in the middle cannot save a review copy as issued.

## Step 3. The ZIP button

In `app/[plant]/cards/zip/route.ts`, when `?card=` is given:

1. Saved in Drive: answer with `fileStream`, with the same file name as today.
2. Not saved: make it, answer, and save it with `after()`.
3. Drive not reachable or not set up: make it and answer as today, and log the reason. A Drive fault must never stop a download.

The page's access check stays as it is (`/cards` right). The Drive link is never shown to anyone. The button already says
"Making…" while it waits, so it needs no change. Without `?card=` (all cards) the route stays as it is.

## Step 4. Make them in the background

New route `app/api/jobs/card-zips/route.ts` (`GET`, `maxDuration = 300`), called by Vercel Cron every 5 minutes (`vercel.json`):

- First line: `if (!jobAuthorized(req)) return unauthorized();`, then `switchedOff("card-zips")`, as the other jobs do. Look at how
  `lib/connectors.ts` lists them and add this one.
- For the newest issue of each plant that makes cards: make and save the ZIPs that are not in Drive, one card after the other.
  Start no new card after 200 seconds; the next run carries on.
- Add the route to `outputFileTracingIncludes` in `next.config.ts` with the Chromium files, as `/*/cards/zip` has. If this is
  missed it works locally and fails only on Vercel.

Why a job and not the Regenerate button: it covers every way a version is made or confirmed (button, Claude, Poly Park sync,
scripts), and it tries again by itself after a failure. A new version's ZIPs are therefore ready some minutes later. A press
before that makes that one card itself and waits, as today.

## Step 5. Tests

- `zipKey`: another plant, issue, card or review state gives another name.
- The ZIP route's order: saved, not saved, Drive failing (with stand-ins for Drive and Chrome).
- `tests/access/api-guard.test.ts` checks the new job by itself: it fails if the first line of step 4 is missing.
- Then type check, lint and all tests.

## Step 6. Try it

1. Locally: press the ZIP of card 4 twice. The first is slow; the second must be fast and start no Chrome. Compare the two files.
2. Confirm an issue only on a test database: confirming cannot be undone from the page.
3. Vercel, after the deploy: call the job once by hand with the secret, look at the function's memory and time in the logs, then
   press the ZIP of cards 3 and 4.

## Good to know

- A layout change in the code does not change ZIPs already saved. To make a version again, put its files in that Drive folder in the
  bin. Do the same if a version is changed by a script, for example withdrawn.
- Two presses at once can save the same ZIP twice. The older one is used; nothing breaks.
- Space: about 10 MB per version, and the same again once it is confirmed. Nothing is deleted by itself.

## Left out on purpose

- All 8 cards in one ZIP: possible later from the saved ones. First check Vercel's limit on the size of an answer.
- The single-card PDF button: it still prints with Chrome.
- If the job still runs out of memory: more memory for that function in Vercel, or the inspection cards printed in parts.
