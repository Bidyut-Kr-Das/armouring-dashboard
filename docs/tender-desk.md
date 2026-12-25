# Tender desk: the tender executive dashboard's connectors

The tender executive dashboard (repo `tender-executive-dashboard`) moved here on 18-Dec-26. Its tables are in our Postgres
`public` schema under the same names (migration `20261218220000_tender_executive`), its code is in `lib/tenderexec/`
(lib, services, actions, controllers, types, verbatim with the imports rewritten), and its API routes are under
`/api/tender-desk/` with the same sub-paths. The connectors work as they did: the app publishes tasks to RabbitMQ,
the workers (repos `tender-automation`, `tender-agent`) do the work and call our webhooks, and each webhook saves the
result and publishes the next queue. Kestra is retired and not ported.

## What moved

| Old app | Here |
|---|---|
| `lib/queue/publisher.ts`, `lib/queue/config.ts`, `lib/rabbitmq.ts` | `lib/tenderexec/queue/publisher.ts`, `lib/tenderexec/queue/config.ts`, `lib/tenderexec/rabbitmq.ts` (unchanged) |
| `lib/webhook-event.ts` (`createWebhookHandler`) | `lib/tenderexec/webhook-event.ts` (unchanged) |
| `app/api/<path>/route.ts` | `app/api/tender-desk/<path>/route.ts` |
| `date-fns`, `p-limit`, `@googleapis/*`, `google-auth-library` | `lib/tenderexec/date-fmt.ts`, `lib/tenderexec/p-limit.ts`, `googleapis` (`google.sheets`, `google.drive`, `google.auth.JWT`) |
| `User.mobile` (WhatsApp deadline reminders) | `tender_assignee.phone`, matched on the association's name (our users have no mobile) |

Not ported: Kestra (`kestra/`, `KESTRA_*`), Pip (`/api/assistant`), the MCP / OAuth server (`/api/mcp`, `/api/oauth/*`),
user admin / sign-in / sign-up (`/api/admin/*`, `/api/auth/*`), credentials (`/api/credentials*`: Links and passwords
are never read here). EMD (`/api/emd*`) and supply history (`/api/supply-history/*`) are ported separately.

## The chain: queue, worker, webhook, next queue

Queue names are in `lib/tenderexec/queue/config.ts`. With `AUTOMATION_VERSION=v2` the download and parsing queues are
`automation-v2:*`; with `v1` they are `tender:tasks` / `tender:parsing`. Each job carries the client id named below
(`client_id` in the payload).

| # | Stage | Queue | Client id (env) | Worker calls back | That webhook publishes next |
|---|---|---|---|---|---|
| 1 | Relevance | `agent:relevance` | `TENDER_AGENT_RELEVANCE_CLIENT_ID` | `/api/tender-desk/webhook/ai-relevance` | none: saves the verdict (the download publish is commented out in the old code too; downloads come from the NIC sync webhook) |
| 2 | Download (`NIC_DOWNLOAD`, published by the NIC sync webhook) | `automation-v2:tasks` | `TENDER_AUTOMATION_AUTOMATION_CLIENT_ID` | `/api/tender-desk/webhook/automation` | `automation-v2:parsing` (one job per file) and `agent:ingestion` |
| 3 | Parsing | `automation-v2:parsing` | `TENDER_AUTOMATION_PARSING_CLIENT_ID` | `/api/tender-desk/webhook/parsing` | none |
| 4 | Ingestion | `agent:ingestion` | `TENDER_AGENT_INGESTION_CLIENT_ID` | `/api/tender-desk/webhook/ingestion` | `agent:intelligence` |
| 5 | Intelligence | `agent:intelligence` | `TENDER_AGENT_INTELLIGENCE_CLIENT_ID` | `/api/tender-desk/webhook/intelligence` | none (agent report saved) |
| - | NIC portal sync | `automation-v2:sync` | `TENDER_AUTOMATION_SYNC_CLIENT_ID` | `/api/tender-desk/webhook/tenders` | relevance (stage 1) for each new tender; NIC downloads on `automation-v2:tasks` |
| - | Feedback | `agent:relevance` (`payload_type: feedback`) | `TENDER_AGENT_FEEDBACK_CLIENT_ID` | `/api/tender-desk/webhook/feedback` | none |
| - | Performance certificate | `agent:performance_cert` | `TENDER_AGENT_PERFORMANCE_CERT_CLIENT_ID` (not in `.env` yet: publishing fails until it is set) | `/api/tender-desk/webhook/performance-certificate` | none |
| - | Results (TenderTiger, Tender247) | (scraper) | (none) | `/api/tender-desk/webhook/result` | none |
| - | WhatsApp | `notifications` exchange | (none) | (none) | sent by `/api/tender-desk/notification/[type]` |

The trigger for stage 1 is the tender desk's AI analysis action (`lib/tenderexec/actions/ai-analysis.ts`) or the NIC
sync webhook. Envelope and per-stage payloads: the old repo's `docs/tender-lifecycle.md` (unchanged).

## Point the workers here: change only the domain

The old app's paths still work here (`next.config.ts` rewrites them to `/api/tender-desk/...`), so moving a worker is a change of
host only, path unchanged:

- tender-agent and tender-automation keep each webhook's URL in their own `webhooks` table (tender-agent
  `PUT /api/webhooks/{id}`, tender-automation `/api/webhooks`): set `<armouring host>/api/webhook/<name>` for
  `automation`, `parsing`, `ingestion`, `intelligence`, `tenders`, `feedback`, `performance-certificate`, `result`, `ai-relevance`.
- tender-agent `.env`: `LASER_URL=<armouring host>`, and `DASHBOARD_MCP_URL=<armouring host>/api/tender-desk/mcp` (the
  performance-certificate lookup: tools `search_supply_history`, `list_item_categories`, `search_items`, header
  `x-api-key` = `EXTERNAL_API_KEY`). `/api/mcp` itself is this app's own MCP and is not rewritten.

Auth (`lib/tenderexec/worker-auth.ts`): the workers already send `X-Webhook-Client-Id` with every event, which is
accepted when it is one of the `TENDER_AGENT_*_CLIENT_ID` / `TENDER_AUTOMATION_*_CLIENT_ID` values (also `x-client-id`,
`client_id` in the body, or a key: `EXTERNAL_API_KEY`, `AUTOMATION_V2_WEBHOOK_SECRET`, `JOB_SECRET`). Anything else: 401.
`ai-relevance` is open, as in the old app (user, 18-Dec-26): it only sets the AI verdict of a tender that exists.
`TENDER_AGENT_PERFORMANCE_CERT_CLIENT_ID` must be set, or that worker's events are refused.

## RabbitMQ (CloudAMQP, reachable from Vercel)

`lib/tenderexec/rabbitmq.ts` `sendConfirmed`: every publish goes on a confirm channel and counts only once the broker has acked
it. A serverless function can be frozen right after it answers, and a connection kept from before can be a dead socket;
the whole send is timed (10 s), and on failure the cached connection is dropped and the publish tried once more.
Checked 18-Dec-26 against the real broker: publish, killed socket, republish, both delivered.

## Scheduler and external callers

No session. The scheduler routes (syncs, `sync/nic`, `reminder/costing-sheet`, `notification/[type]`) check `JOB_SECRET`, as armouring's
other jobs (user, 18-Dec-26; `Authorization: Bearer <secret>` or `x-api-key: <secret>`, so Ofelia's `ted-sync.sh` works with
`LASER_TED_API_KEY` = `JOB_SECRET`). `external`, `external/gtp` and `mcp` keep `EXTERNAL_API_KEY` (other apps, tender-agent). Point Ofelia
(hourly, `POST`, no body; see the old repo's `docs/scheduler.md`) at these paths, or at the old ones (`/api/sync-dockets` …,
rewritten). **`sync-bom` is deprecated** (user, 18-Dec-26): its BOM API (`BOM_API_URL=http://bom:...`) is on the office LAN only, so
from the hosted app it fails; the route stays, the `Bom` table is read only. Drop the Ofelia job `ted-sync-bom` or let it fail.
Also LAN-only: the indexers and document routes (network shares) and S3/MinIO at 192.168.x.

- `/api/tender-desk/sync-dockets`, `/api/tender-desk/sync-costing-smartsheet`, `/api/tender-desk/sync-bom`,
  `/api/tender-desk/sync-to-merged`, `/api/tender-desk/sync-quotation`, `/api/tender-desk/sync-cont-dump`,
  `/api/tender-desk/sync/nic`
- `/api/tender-desk/notification/[type]`, `/api/tender-desk/reminder/costing-sheet`
- `/api/tender-desk/external` (POST) and `/api/tender-desk/external/gtp` (GET) for other apps
- `/api/tender-desk/health` (GET / HEAD, no key: it only runs `SELECT 1`)

These paths are in `JOB_APIS` (`lib/access/pages.ts`). Every other `/api/tender-desk/*` route needs a session: GET a
read grant on `/tender-desk`, other methods its write grant (`upload` and `upload-result` check it again themselves: the gate does not know the old address `/api/upload-result`). `/api/tender-desk/sync` and `/refresh-all` also need the
admin or developer role; writes to `column-*` and `sop-responsibilities` need the developer role, as in the old app.

## Env keys

Copied from the old app's `.env`: `RABBITMQ_URL`, `AUTOMATION_VERSION`, `TENDER_AGENT_*_CLIENT_ID`,
`TENDER_AUTOMATION_*_CLIENT_ID`, `AUTOMATION_V2_WEBHOOK_SECRET`, `EXTERNAL_API_KEY`, `N8N_*`, `EVOLUTION_*`,
`BOM_API_URL`, `BOM_API_KEY`, `S3_*`, `AWS_*`, `GOOGLE_*`, `GDRIVE_*`, `SMARTSHEET_SHEET_ID`, the network paths
(`COSTING_FILE_NETWORK_*`, `INDEXER_NETWORK_*`, `SUPPLY_NETWORK_*`, `TYPE_TEST_FILES_PATH`, `CONDUTOR_*`,
`OLD_RA_EXCEL_PATH`, `OLD_FILES`), `CHROME_PATH`, `ENVIRONMENT`.

Three names this app already used with other values are stored with a prefix, and the code reads the prefixed one
first: `TENDER_EXEC_SMARTSHEET_API_TOKEN`, `TENDER_EXEC_OPENAI_API_KEY`, `TENDER_EXEC_COSTING_FILE_NETWORK_PATH`.

On Vercel (or wherever this runs) the same keys must be set. RabbitMQ, the network shares and the BOM API are on the
office network: routes that use them only work where that network is reachable.

## ENVIRONMENT stays non-PROD until the old app is off

`ENVIRONMENT !== "PROD"` makes the WhatsApp deadline notifications (`/api/tender-desk/notification/[type]`) a dry run
(counted, not sent or marked) and points the new-tender n8n webhook (`lib/tenderexec/webhook.ts`) at
`N8N_WEBHOOK_URL_TEST`. While the old app still runs with `ENVIRONMENT=PROD`, keep this app at `ENVIRONMENT=dev`, or
both would send those messages twice.

Not gated by `ENVIRONMENT` (only extra logging), exactly as in the old app: the n8n mails for EMD payment, EMD email,
certificate email and reverse auction (`lib/tenderexec/integrations/n8n.ts`). They go out when a user (or job) does the
action here, so do those actions in one app only until the switch.

RabbitMQ publishing is not gated by `ENVIRONMENT`: a webhook that receives a worker's callback publishes the next stage
from whichever app the worker called. Move all workers' callback URLs at once, then switch the scheduler, then set
`ENVIRONMENT=PROD` here and switch the old app off.
