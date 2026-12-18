# Enquiry mailboxes: setup (one time)

The app reads enquiry mails straight from Laser's own mailboxes and links each thread to its docket, with its files
(`lib/tender/mailbox-feed.ts`, job `/api/jobs/enquiry-mailbox`, every 15 minutes). It only reads: nothing is sent, moved,
labelled or deleted. It uses the same Google service account as the order mailbox (`docs/order-mail-setup.md`).

## 1. Google Workspace admin (laserpowerinfra.com)

1. Admin console > Security > Access and data control > API controls > Manage domain-wide delegation.
2. Find the app's service account (its client ID, the one already used for the order mailbox), or add it.
3. Its OAuth scopes must include `https://www.googleapis.com/auth/gmail.readonly`. Save.

Delegation covers every mailbox of the domain; the app reads only the ones named in step 2 below.

## 2. Vercel (project armouring-dashboard), Environment Variables, Production

| Name | Value |
|---|---|
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | already set if the order mailbox works; else the service account's email |
| `GOOGLE_SERVICE_ACCOUNT_KEY` | already set if the order mailbox works; else its private key |
| `ENQUIRY_MAILBOXES` | `puja.agarwal@laserpowerinfra.com` (more: comma-separated; `enquiry@laserpowerinfra.com` if it is a mailbox, not only a group) |
| `ENQUIRY_MAILBOX_QUERY` | optional. Default: mails to or cc `enquiry@laserpowerinfra.com`, or with RFQ / enquiry / inquiry / tender / requirement in the subject |
| `ENQUIRY_MAILBOX_FIRST_DAYS` | optional. How far back the first run reads: 30 days by default, at most 120 |

Redeploy after saving. Only `@laserpowerinfra.com` mailboxes are read; a Gmail address (laserentry.six@gmail.com) cannot be.

## 3. Check

Connectors page, Sync jobs: "Enquiry mailboxes" is On. Within 15 minutes the enquiry mails list fills; a linked thread shows on
its docket ("Status history, price variation and mails"), its files among the docket's attachments, where AUTO GTP reads them.
A thread that matches no docket waits on the mails page; this job never makes an enquiry by itself.
