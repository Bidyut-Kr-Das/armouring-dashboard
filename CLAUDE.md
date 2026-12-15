@AGENTS.md

# Tables (user rule, 10-Dec-26)

- Every data table in the app is the ONE shared table: `components/table/` (port of the tender executive dashboard's v2 DataTable), served
  server-side through `lib/tables/defs*.ts` and `/api/tables/<name>` (+ `/facets`): server-side pagination, search, sort, column filters
  with facet counts. See the HOW-TO at the top of `lib/tables/defs.ts`.
- Never add another table component, a raw `<table>` for data, `SortTable`, or a page-local table. Missing feature → add it to
  `components/table/` so every page gets it.
- Only exceptions: printed production-card documents (`app/[plant]/cards/*` card layouts that print as the issued card) and charts.
- Design follows the tender executive dashboard v3 design system (`app/v3.css`).

# One table per page (hard rule, user 15-Dec-26)

- A page shows at most ONE data table. Never stack tables on top of each other.
- More tables needed → split them into inner tabs on the page (the page's tab row, below the sidebar level), one table per tab;
  text, drawings and source notes go in an Overview tab. Example: `app/[plant]/khg-unit/[section]/page.tsx` (`InnerTabs`, `?tab=`).
