# Link panel: Tenders app <-> Club & Run (terminal-style block)

Laser cable / conductor business only. GMD, Ceebuild and UIC data is never linked.

## What it does
1. **Won order -> production plan.** Matches ERP contract lines (Tenders side) to Club & Run plan rows on exact keys, in this order: contract no, client PO no, quotation no, docket no. Same item + similar customer + quantity within 5% is only a *candidate*; a person confirms it.
2. **Production status -> tender / order view.** `GET /api/link/context?q=<docket|contract|PO|quotation>` returns ordered / planned / produced / dispatched quantity, plan rows, contract schedule end, days late and flags (LD / PV risk). Dispatched quantity comes from Supply history.
3. **Chatbot across both.** `chatbot/tools.json` gives the Club & Run chatbot two read-only tools (`get_order_status`, `list_late_orders`). No write tool is exposed to the chatbot.
4. **Terminal-style panel.** `<LinkTerminal />` (src/components). It looks like a console but is NOT a shell: each line goes to `POST /api/link/cmd`, which runs one of a fixed list of commands (`help`, `status`, `show`, `late`, `unlinked`, `candidates`, `links`, `log`, and `link` / `accept` / `unlink` which need role planner or admin and a `confirm <token>` step). Nothing typed reaches a shell, a SQL string or a file path.

## Files
- `sql/001_app_link.sql` – tables erp_cont, erp_qtn (skip if the TENDER DUMP sync already made them), view v_won_orders, tables app_link, link_event. Additive, safe to re-run.
- `src/lib/engine.ts` – matching and order status (pure functions). `commands.ts` – the panel commands. `store.ts`, `pg-store.ts` – storage. `adapters/tenders.ts`, `adapters/clubrun.ts` – the two sources. `wiring.ts` – the only file that touches the host app.
- `src/app/api/link/cmd/route.ts`, `src/app/api/link/context/route.ts` – Next.js routes. `src/components/LinkTerminal.tsx` – the panel.
- `test/` – 16 tests (`npm test`).

## Install (Asmita)
1. Run `sql/001_app_link.sql` on the Tenders app database. Make sure erp_cont / erp_qtn are filled from the TENDER DUMP sheet (CONT DUMP, QTN DUMP). If the dump has no client PO no or schedule end column, those stay empty and the PO match and late flags just do not fire.
2. Copy `src/lib`, `src/app/api/link`, `src/components/LinkTerminal.tsx` into the app. Add the `pg` package if it is not there.
3. Set env: `DATABASE_URL`, `TENDERS_BASE_URL` (http://192.168.1.123:3125), and for Club & Run: `CLUBRUN_PLAN_URL`, `CLUBRUN_FIELD_MAP` (JSON, our field -> Club & Run field), optional `CLUBRUN_ROWS_PATH`. See the header of `adapters/clubrun.ts` for an example.
4. In `wiring.ts` check `getUser()` against the app's real session and roles (default: no session = no access, unknown role = read-only).
5. Add `<LinkTerminal />` to a page (for example a "Link" tab in Club & Run and a panel in the Tenders docket drawer). Register `chatbot/tools.json` in the Club & Run chatbot.

## Verified / not verified
- Verified here: matching rules, status and late logic, every command incl. role and confirm flow, the Club & Run field mapper, dispatch aggregation, and the SQL (run on a real Postgres engine, PGlite): view join, upsert, idempotent re-run. 16 / 16 tests pass; code type-checks except the `pg` import (host dependency).
- NOT verified: Club & Run itself. Its server did not answer from the office Chrome when this was built, so its table / field names are unknown and are set through `CLUBRUN_FIELD_MAP`. The panel component and Next.js routes were not run inside the real apps. The erp_cont / erp_qtn column names follow the CONT DUMP / QTN DUMP headers noted in the Project docs (CONTRACT_NO, ITEM_CODE, QUOTATION_NO, CONTRACT_QTY; QUOTATION_NO, ENQUIRY_NO, ITEM_CODE) and need a check against the real sheet.
