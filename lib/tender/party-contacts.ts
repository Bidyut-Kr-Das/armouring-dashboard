// A party's contact numbers and emails, kept in the database (user, 18-Dec-26): party_name (each way a party is written -> its key) and
// party_contact (one row per number or email of a party), as the GMD quotation dashboard keeps its masters in a lookup table (type, value, active).
// Filled here from what is typed on the party's enquiries and from the WhatsApp contact master; the enquiry list (lib/tables/defs-tender.ts)
// reads these tables, so a number or an email known for a party shows on all its enquiries. Run after every Smartsheet import, after an
// edit of an enquiry's number or email, and after the contact sheet is imported. Safe to repeat.
import { personName } from "../tables/person-name.ts";
import { UTIL_KEY } from "../tables/utility.ts";
import type { Db } from "./sql.ts";

/** One number per entry of a typed "Contact No" (several are typed with a comma, a slash or a new line). */
export const PHONE_SPLIT = "[,;/\\n]+|\\s{3,}";

export async function refreshPartyContacts(db: Db): Promise<{ parties: number; contacts: number }> {
  await db.query(`INSERT INTO party_name (party_name, party_key)
    SELECT party_name, ${UTIL_KEY("party_name")} FROM (SELECT DISTINCT party_name FROM enquiry WHERE party_name IS NOT NULL AND deleted_at IS NULL) x
    ON CONFLICT (party_name) DO UPDATE SET party_key = EXCLUDED.party_key WHERE party_name.party_key <> EXCLUDED.party_key`);
  // Our own addresses (a mail forwarded inside the company) are not the party's. A contact marked Verify, or one that names no person, is left out (16/17-Dec-26).
  // A number both typed and in the WhatsApp master is one row, with the person's name. A row switched off (is_active false) is never touched.
  await db.query(`WITH said AS MATERIALIZED (
      SELECT p.party_key AS key, e.enquiry_date AS day, coalesce(nullif(btrim(t."contactNo"), ''), e.enquiry_contact_no) AS nos, coalesce(nullif(btrim(t."emailId"), ''), e.enquiry_from_email) AS mails
        FROM enquiry e JOIN party_name p ON p.party_name = e.party_name LEFT JOIN "SmartsheetTender" t ON t."docketNumber" = btrim(e.docket_no) WHERE e.deleted_at IS NULL AND p.party_key <> ''),
    fresh AS (
      SELECT key, 'PHONE' AS kind, right(regexp_replace(x, '\\D', '', 'g'), 10) AS norm, max(btrim(x)) AS value, NULL::text AS label, 'enquiry' AS source, max(day) AS last_seen
        FROM said, regexp_split_to_table(nos, '${PHONE_SPLIT}') x WHERE length(regexp_replace(x, '\\D', '', 'g')) >= 6 GROUP BY 1, 3
      UNION ALL
      SELECT key, 'EMAIL', lower(btrim(m)), lower(btrim(m)), NULL, 'enquiry', max(day)
        FROM said, regexp_split_to_table(mails, '[,;\\s]+') m WHERE m ~ '^[^@]+@[^@]+\\.[^@]+$' AND m !~* '@laserpowerinfra\\.com$' GROUP BY 1, 3
      UNION ALL
      SELECT key, 'PHONE', right(whatsapp_no, 10), '+' || whatsapp_no, name, 'whatsapp', NULL
        FROM (SELECT ${UTIL_KEY("party_company")} AS key, ${personName("contact_name", "party_company")} AS name, whatsapp_no FROM master_contact WHERE match_status IS DISTINCT FROM 'Verify' OFFSET 0) m
        WHERE key <> '' AND name IS NOT NULL),
    best AS MATERIALIZED (SELECT DISTINCT ON (key, kind, norm) f.key, f.kind, f.norm, f.value, f.label, f.source, (SELECT max(g.last_seen) FROM fresh g WHERE (g.key, g.kind, g.norm) = (f.key, f.kind, f.norm)) AS last_seen
      FROM fresh f ORDER BY key, kind, norm, (source = 'whatsapp') DESC, value),
    gone AS (DELETE FROM party_contact p WHERE p.is_active AND NOT EXISTS (SELECT 1 FROM best b WHERE (b.key, b.kind, b.norm) = (p.party_key, p.kind, p.norm)))
    INSERT INTO party_contact (party_key, kind, norm, value, label, source, last_seen)
    SELECT key, kind, norm, value, label, source, last_seen FROM best
    ON CONFLICT (party_key, kind, norm) DO UPDATE SET value = EXCLUDED.value, label = EXCLUDED.label, source = EXCLUDED.source, last_seen = EXCLUDED.last_seen
      WHERE party_contact.is_active AND (party_contact.value, party_contact.label, party_contact.source, party_contact.last_seen) IS DISTINCT FROM (EXCLUDED.value, EXCLUDED.label, EXCLUDED.source, EXCLUDED.last_seen)`);
  const n = (await db.query(`SELECT (SELECT count(*)::int FROM party_name) AS parties, (SELECT count(*)::int FROM party_contact) AS contacts`)).rows[0];
  return { parties: n.parties, contacts: n.contacts };
}
