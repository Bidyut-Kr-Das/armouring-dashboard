// Emails review: reads the two mail sheets, read-only. A copy is kept for two minutes so that turning a page does not read thousands of rows again.
import { MAIL_MAPPING_SHEET } from "../flow/sources/mail-trail.ts";
import { batchGet } from "../sheets/client.ts";
import { parseDocuments, parseMailLog, parseRules, type ReviewDocument, type ReviewMail } from "./rows.ts";

export const TRIAGE_SHEET = { id: "1QutZUA2RkS5GjSUjGreiNU1wVnQRGTGREgYhLSddKSo", name: "Mail Triage Tracker" } as const;
const FRESH_MS = 2 * 60_000;

/** Today in India, yyyy-mm-dd. */
export const indiaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

function kept<T>(read: () => Promise<T>) {
  let at = 0;
  let copy: Promise<T> | null = null;
  return () => {
    if (!copy || Date.now() - at > FRESH_MS) {
      at = Date.now();
      const p = read();
      copy = p;
      p.catch(() => { if (copy === p) copy = null; }); // a failed read is tried again at once
    }
    return copy;
  };
}

export const loadReviewMails: () => Promise<ReviewMail[]> = kept(async () => {
  const [log, rules] = await batchGet(TRIAGE_SHEET.id, ["'Mail Log'!A:S", "'Action Rules'!A:J"]);
  return parseMailLog(log, parseRules(rules), indiaToday());
});

export const loadReviewDocuments: () => Promise<ReviewDocument[]> = kept(async () => {
  const [values] = await batchGet(MAIL_MAPPING_SHEET.id, [`'${MAIL_MAPPING_SHEET.tab}'!A:T`]);
  return parseDocuments(values);
});
