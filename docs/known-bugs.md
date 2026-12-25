# Known bugs, to fix later

Found on 25-Dec-26 by reading the code. None is fixed, and none was tried on the live site. Delete an entry when it is fixed.

1. **Supply certificate PDF should fail on Vercel.** `lib/tenderexec/generate-offer-pdf.ts` looks for a Chrome installed on the
   computer; Vercel has none, and no setting helps. Used by Generate and Mail on the supply history page (`lib/tenderexec/supply-edit.ts`).
   Fix: open the browser the way `lib/cards/pdf.ts` does (`@sparticuz/chromium`), and add the page to that list in `next.config.ts`.
2. **The daily price-move check calls an address that does not exist.** `.github/workflows/price-move.yml` posts to
   `/api/jobs/price-move`; there is no such route. The job is at `/api/sync/quote-price-move` (POST, same `JOB_SECRET`). Fix: correct the
   address in the workflow.
3. **Tender desk mails that are not sent show no error.** With their address not set, the new-tender, EMD payment and reverse auction
   webhooks return quietly, and the page carries on as if they went (`lib/tenderexec/webhook.ts`, `lib/tenderexec/integrations/n8n.ts`,
   called from `lib/tenderexec/actions/tender.ts`). Fix: tell the user that the mail was not sent.
4. **WhatsApp messages counted as sent when they were not.** While `ENVIRONMENT` is not `PROD`, `sendWhatsAppNotifications`
   (`lib/tenderexec/whatsapp-notifications.ts`) adds to `sent` without sending; only `dryRun: true` in the answer tells. Fix: count
   them apart.
5. **Webhook addresses are written to the log.** `lib/tenderexec/integrations/n8n.ts` prints `N8N_EMD_WEBHOOK_URL` and
   `N8N_RA_WEBHOOK_URL` with `console.log`. Fix: delete the two lines.

Clean-up, not a bug: nothing calls `lib/tenderexec/services/lcSmartsheetService.ts` or `smartsheetOrganizationSync.ts` any more.
