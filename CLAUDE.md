@AGENTS.md

# Tables (user rule, 10-Dec-26)

- Every data table in the app is the ONE shared table: `components/table/` (port of the tender executive dashboard's v2 DataTable), served
  server-side through `lib/tables/defs*.ts` and `/api/tables/<name>` (+ `/facets`): server-side pagination, search, sort, column filters
  with facet counts. See the HOW-TO at the top of `lib/tables/defs.ts`.
- Never add another table component, a raw `<table>` for data, `SortTable`, or a page-local table. Missing feature → add it to
  `components/table/` so every page gets it.
- No search bar over a table (hard rule, user 15-Dec-26): a whole-table search costs ~10× a column filter. Searching
  happens only in a column's filter (its "contains" box). The shared table has no top search box; do not add one back.
- A column header holds no input field (hard rule, user 16-Dec-26): every search box, Min / Max or date range goes inside
  that column's filter button (`ColumnFilterPanel`, components/table/column-filter.tsx), never in the header row itself.
- Fit to the screen is vertical only (user, 16-Dec-26): the table fills the page's height; columns keep their width and
  the table scrolls sideways. Never shrink columns to the window's width.
- Only exceptions: printed production-card documents (`app/[plant]/cards/*` card layouts that print as the issued card) and charts.
- Design follows the tender executive dashboard v3 design system (`app/v3.css`).

# Page layout (hard rule, user 25-Dec-26)

- The whole rule is in `AGENTS.md`, "Page layout", and holds for every page and every team. In short: one-line `PageHeader`,
  one row of `Stat` cards in `Stats`, forms and decisions in a closed `Accordion`, `InnerTabs`, then the shared table down to
  the window's bottom. Every status, count or tag is `Badge`.
- Never make a page's own card, badge, accordion, header or page frame. Something missing is added to the shared part
  (`components/ui/`). Examples: `/design-system/layouts`. Guard: `tests/ui/page-layout.test.ts`.

# Number cards and filter badges (hard rule, user 15-Dec-26)

- Number cards at the top of a page are small: `Stat` in `Stats` (components/ui/stat.tsx), the table's own figures (`stats`)
  included. Never page-filling display figures.
- A row of filter choices (person, period, grouping) is badges, not tabs: `LinkSwitch` (components/flow/page.tsx), made of
  `ToggleBadge` (components/ui/badge.tsx). The chosen one has a filled tick, a ring and bold text, so on and off are clear
  without the colour; a choice that counts 0 is not shown (user, 25-Dec-26).
- Badges are the one `Badge` (components/ui/badge.tsx): `rounded-full`, a soft tint (`bg-*-soft` + matching text), never a
  solid colour background.

# No emoji (hard rule, user 15-Dec-26)

- Never use emoji anywhere on the website: labels, buttons, cards, badges, messages, data strings shown on a page. Use words,
  or a lucide-react icon where an icon is needed.
- No text arrows either (←, →, ▶, ->): use lucide-react arrows / chevrons.

# One table per page (hard rule, user 15-Dec-26)

- A page shows at most ONE data table. Never stack tables on top of each other.
- The table fills the rest of the page (down to the window's bottom), and the page itself does not scroll (user, 16-Dec-26); never under 160 px (`MIN_HEIGHT` in
  components/table/data-table.tsx); its rows scroll inside it, not the page.
- More tables needed → split them into inner tabs on the page (the page's tab row, below the sidebar level), one table per tab;
  text, drawings and source notes go in an Overview tab. Example: `app/[plant]/khg-unit/[section]/page.tsx` (`InnerTabs`, `?tab=`).

# No max width on any page (hard rule, user 22-Dec-26)

- A page's content fills the page's width. Never cap a page, a form, a grid, a section, a text block or a message with
  `max-w-*` / `max-width`: no `mx-auto max-w-…` column, no `ch` measure on page text.
- The same for the ported apps: `components/khg/apps/*/style.css`, and the Legal desk copy (`lib/legal/desk-html.ts`).
- Not a page's width, so they may keep one: what floats over the page (dialog, sheet and what is inside it, popover, tooltip),
  a chat bubble, a chip or select that must not overflow (`max-w-full`, truncation), the one centred card of a page that is
  only that card (sign-in, no access, "no cards yet"), and printed documents (production cards, CSD, mail templates).

# No Postgres inside Node, and no open job route (hard rules, user 25-Dec-26)

- The whole rules are in `AGENTS.md` and hold for every team. Never PGlite or any other Postgres inside Node, in a test, a script or
  the app: SQL is tested on `TEST_DATABASE_URL`, or not at all.
- Every handler under `app/api/jobs/` and `app/api/sync/`, GET included, starts with `if (!jobAuthorized(req)) return unauthorized();`.
  The user agent proves nothing.

# Mail goes through n8n (hard rule, user 23-Dec-26)

- Every mail the app sends goes through `sendMail` (`lib/tender/price-move.ts`) to the ONE n8n workflow
  "Mail – send via Gmail (all mails)": a POST with the header `x-mail-key` and the body `to`, `cc`, `bcc`, `subject`,
  `body` (plain text) or `html`, `replyTo`, `senderName`, `ref`; it answers `{ ok, messageId, threadId }`.
- Its address and key are the settings `N8N_MAIL_URL` and `N8N_MAIL_KEY`, never written in the code or the docs (this
  repository is public).
- Never add another mail route: no new SMTP call, no mail API, no n8n webhook for one feature. Something missing (an
  attachment, another sending mailbox) is added to that workflow, so every mail gets it.
- `lib/mail/smtp.ts` and the old quotation webhook (`N8N_QUOTE_MAIL_URL`) are used only while `N8N_MAIL_URL` is not set.
- WhatsApp has its one route too: `withNotifier` (`lib/tender/notify.ts`) to the RabbitMQ queue `notifications`.

# GTP and CSD: Manager checks, Executive makes (hard rule, MD 22/23-Dec-26)

- The rules live in `docs/gtp/` (README lists them): GTP value-source rules A, B and D1-D4, the GTP Manager's
  14-point checklist and decided values, the training log, the CSD drawing standard, the AI Research Manager.
  A rule change goes into `docs/gtp/` in the same pull request as the code.
- A GTP or CSD is never released by the one who made it. The Executive (AUTO GTP, CSD drawing) makes the draft; the
  Manager (`lib/gtp/manager.ts`, `lib/tender/csd-manager.ts`) asks its questions in one token, checks and releases.
- Guardrail on the Manager: the party's GTP copy and the GTP mail go out only after the Manager released that very
  draft (`managerBlock`, `lib/gtp/generate-for-record.ts`). No override; do not weaken it or its test.
- Harness on the Executive (`lib/gtp/harness.ts`): tender GTP values only from the party's documents and the
  standards they refer to (IS, IEC, ASTM...), never masters or habit; armour at 85% minimum coverage; copper tape
  overlap 10% minimum; never under the spec / IS nominal; every calculated value with its working.
- Optimisation is compulsory where the customer fixes no value (D3); nothing outside the referred standards (D2).
- An outside AI's answer is never a value: `lib/research/manager.ts` only writes prompts for a person to run.

# Card priorities come only from Club & Run (hard rule, MD 22-Dec-26)

- The Kharagpur production card plans lots ONLY in Club & Run order: lot run order, then the order inside the lot.
  A priority is given by changing the run order in Club & Run (app), never in code.
- Never write a party name, a production order number, a lot number or a fixed date into the planner
  (`lib/cards/no3/*`) or into `prisma/data/kgp_card3_routes.json` `md` (general switches only: dec10, dec11, notToRun, ruleI).
  Code holds general machine rules only: machine, size, cable type, rate, limits.
- A lot that may not start before a date carries `RM ready: DD-Mon-YY` in its Club & Run remarks.
- `tests/cards/no3-no-order-rules.test.ts` fails if any of this comes back. Do not weaken it; ask the MD instead.
