# Emails review (`/emails-review`)

Asked by Puja, 17-Dec-26. Read-only: nothing on this page writes to a sheet or a mailbox.

| Tab | Source |
| --- | --- |
| Needs action, Forwarded, All mails | Google Sheet "Mail Triage Tracker", tab Mail Log |
| Documents | Google Sheet "Mail Documents – Mapping Guideline", tab MAPPING |

- **Days open and Due** are worked out in `lib/emails-review/rows.ts` from the mail date and the tracker's Action Rules tab (remind / escalate days). A type with no rule uses 1 and 2 days. The sheet's own cells are not used: rows added by n8n have "0" and blanks there.
- **Access:** admins and developers only (`roles` on the tables, and the page itself), because the log holds HR, legal and complaint mails. No other role starts with the page.
- **All companies:** unlike Business Flow's mail trail (Laser only), this page shows Laser, GMD, UIC, Ceebuild and Dailmer mails.
- **Before it goes live:** share both sheets, view only, with the service account (`GOOGLE_SERVICE_ACCOUNT_EMAIL`). Until then the page says the sheet could not be read.
- The sheets are read again after two minutes.
