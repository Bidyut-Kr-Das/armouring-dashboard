// The final GTP goes out as one PDF attachment, as the technical team sends it today (Puja, 15-Dec-26; reference mails:
// ENQ-22412 ARS Trading 15-Dec-26 "GTP and CSD - 22412 - 1C HT XLPE Al Armoured 11kV and 33kV.pdf", Solar DC cable 11-Dec-26,
// Adani PO 23131724 10-Nov-26): a reply on the docket's own thread to the account holder, the standard CC list, a short body naming
// the docket, party and items, and the reviewer's instructions to modify (if any) above the signature.
import type { Db } from "./sql.ts";
import { requiredSql } from "./item-docs-rules.ts";

/** Who the technical team copies on every GTP / CSD mail (reference mails above). */
export const GTP_MAIL_CC = [
  "techsupport@laserpowerinfra.com", "soumyashree@laserpowerinfra.com", "enquiry@laserpowerinfra.com", "sunil.sharma@laserpowerinfra.com",
  "devesh@laserpowerinfra.com", "sambhu@laserpowerinfra.com", "praveen.paul@laserpowerinfra.com",
];

export interface GtpMail { docket: string; to: string[]; cc: string[]; subject: string; body: string; attachmentName: string; withCsd: boolean; note: string }

const shortDocket = (d: string) => d.match(/ENQ-?\s*(\d+)/i)?.[1] ?? d;
const fileSafe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);

export async function draftGtpMail(db: Db, docket: string, instructions = ""): Promise<GtpMail | null> {
  const e = (await db.query(
    `SELECT e.docket_no, e.party_name, e.account_holder,
            (SELECT u.email FROM users u WHERE lower(btrim(u.name)) = lower(btrim(e.account_holder)) LIMIT 1) AS holder_email,
            array_remove(array_agg(DISTINCT coalesce(nullif(btrim(split_part(i.propose_erp_item, '@', 1)), ''), btrim(i.party_item_name))), NULL) AS items,
            bool_or(${requiredSql("CSD")}) AS csd
       FROM enquiry e LEFT JOIN enquiry_item i ON i.docket_no = e.docket_no AND i.deleted_at IS NULL
      WHERE e.docket_no = $1 AND e.deleted_at IS NULL GROUP BY e.docket_no, e.party_name, e.account_holder`, [docket])).rows[0];
  if (!e) return null;
  const items: string[] = (e.items ?? []).filter(Boolean);
  const itemText = items.length <= 3 ? items.join(" / ") : `${items.slice(0, 3).join(" / ")} and ${items.length - 3} more`;
  const what = e.csd ? "GTP & Drawings (CSD)" : "GTP";
  const name = `${e.csd ? "GTP and CSD" : "GTP"} - ${shortDocket(e.docket_no)} - ${fileSafe(itemText || "items")}.pdf`;
  const extra = instructions.trim() ? `\n\nPlease note:\n${instructions.trim()}` : "";
  return {
    docket: e.docket_no, to: e.holder_email ? [e.holder_email] : [], cc: GTP_MAIL_CC, withCsd: !!e.csd,
    subject: `${e.docket_no} - ${what} - ${e.party_name ?? ""}`.trim(),
    body: `Dear Sir,\n\nPFA the ${what} against Docket No. ${e.docket_no} (M/s ${e.party_name ?? ""}) for ${itemText || "the enquired items"}.${extra}\n\nRegards,`,
    attachmentName: name,
    note: e.holder_email ? "Reply on the docket's enquiry thread, as the technical team does." : `No login found for account holder "${e.account_holder ?? ""}": add the To address.`,
  };
}
