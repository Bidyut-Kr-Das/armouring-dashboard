# Legal (`/legal`)

Asked by the MD, 21-Dec-26: the legal subjects and their action cards, moved from his Legal app on claude.ai. This repository is
public: never put a case, a party, a date or a document into the code, the tests or the docs. Samples say "Party A".

| Page | What it is |
| --- | --- |
| `/legal` | Subjects: court, protection in force, next date, open cards. A click on a row opens the case details, notes and suggestions |
| `/legal/cards` | Action cards. A click on a row opens the card: approve / reject, info ticks, suggestions, files, close with proof, reminder. `?subject=<name>` and `?card=<id>` open on one |

## Rules (`lib/legal/rules.ts`, `lib/legal/store.ts`)

- **Access is by name.** No role starts with Legal, not even the admin. A developer gives it on `/dev/access`: read, or change. As on
  every page, a developer can open it.
- **Only the MD decides.** Approve and reject need the director or admin role and Legal with change rights. A developer cannot.
- A card added by anyone else waits for the MD's approval, and cannot be closed before it.
- A card closes only with proof (also a database check). A rejected card is kept, not shown.
- A suggestion gets one answer. Its writer can take it back only while it is unanswered.
- The usage log says who did what and on which row, never the words: people without Legal read that log.
- **Remind me** opens Google Calendar's new-event page filled in; the reader saves it there. It holds the subject's name and a link, not the card's words.

## To go live

1. Apply the migration `20261221200000_legal` to Kharagpur's database, and with `PLANT_SCHEMA=dhulagori` as every migration (the tables stay empty there).
2. `/dev/access`: give Legal to the MD (change), and to the people he names. The MD's role must be director or admin for the Approve button.
3. Files: make a Legal folder in Google Drive with the app's own Drive login (as the HR folder), share it only with those people, and set
   `LEGAL_DRIVE_FOLDER_ID` in Vercel. Until then a card says that files cannot be added yet.
4. Move the records once: `npm run import:legal -- <file.json> <MD's sign-in address> --dry`, then without `--dry`. The file holds case facts:
   keep it out of the repository and delete it afterwards. A second run adds only what is new.

## Not built yet

- The legal manager (Claude) still works in the claude.ai app. To work here it needs read and write tools in `lib/mcp/server.ts`, through `lib/legal/store.ts`.
- Reading legal mails and the MD's WhatsApp digest.

Tests: `npx vitest run tests/legal`; the database part needs `LEGAL_TEST_DATABASE_URL`, a Postgres on this computer with the migrations applied (it empties the legal tables).
