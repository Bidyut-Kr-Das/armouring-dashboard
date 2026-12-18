// Emails review (Puja, 17-Dec-26): the mail triage log and the documents saved from mails, read live from their two sheets.
// Admins and developers only: the log holds HR, legal and complaint mails of every group company. The sheet reader is
// loaded inside rows(), so nothing of googleapis comes into code that imports the table list.
import type { ColumnDef, RowsTableDef } from "./defs.ts";

const ROLES = ["admin"] as const;
const MAIL_COLUMNS: ColumnDef[] = [
  { key: "id", label: "Id", kind: "text", hidden: true },
  { key: "due", label: "Due", kind: "text", tones: { Escalate: "critical", "Reminder due": "warning", "In time": "neutral", Closed: "good" } },
  { key: "daysOpen", label: "Days open", kind: "number", format: "int" },
  { key: "date", label: "Mail date", kind: "day" },
  { key: "mailType", label: "Mail type", kind: "text" },
  { key: "subject", label: "Subject", kind: "text", wrap: true },
  { key: "from", label: "From", kind: "text" },
  { key: "party", label: "Company / client", kind: "text" },
  { key: "action", label: "Action taken", kind: "text", wrap: true },
  { key: "forwardedTo", label: "Forwarded to", kind: "text" },
  { key: "awaited", label: "Reply awaited from", kind: "text" },
  { key: "status", label: "Status", kind: "text" },
  { key: "notes", label: "Notes", kind: "text", wrap: true },
  { key: "mail", label: "Mail", kind: "text", link: true },
];

type Pick = "open" | "forwarded" | "all";
const mails = (name: string, title: string, pick: Pick): RowsTableDef => ({
  name,
  title,
  columns: MAIL_COLUMNS,
  defaultSort: pick === "open" ? { key: "daysOpen", dir: "desc" } : { key: "date", dir: "desc" },
  defaultSize: 50,
  roles: ROLES,
  rows: async () => {
    const [{ loadReviewMails }, { isForwarded, isOpen }] = await Promise.all([import("../emails-review/data.ts"), import("../emails-review/rows.ts")]);
    const rows = await loadReviewMails();
    return pick === "open" ? rows.filter(isOpen) : pick === "forwarded" ? rows.filter(isForwarded) : rows;
  },
});

const DOCUMENTS: RowsTableDef = {
  name: "emails-documents",
  title: "Documents from mails",
  columns: [
    { key: "id", label: "Id", kind: "text", hidden: true },
    { key: "date", label: "Mail date", kind: "day" },
    { key: "company", label: "Company", kind: "text" },
    { key: "docType", label: "Document type", kind: "text" },
    { key: "status", label: "Status", kind: "text" },
    { key: "fileName", label: "File", kind: "text", wrap: true },
    { key: "party", label: "Client / label", kind: "text" },
    { key: "subject", label: "Mail subject", kind: "text", wrap: true },
    { key: "from", label: "From", kind: "text" },
    { key: "docket", label: "Docket no.", kind: "text", copy: true },
    { key: "po", label: "PO / LOA no.", kind: "text", copy: true },
    { key: "chain", label: "Flow chain", kind: "text" },
    { key: "duplicate", label: "Duplicate check", kind: "text" },
    { key: "drive", label: "Document", kind: "text", link: true },
    { key: "mail", label: "Mail", kind: "text", link: true },
  ],
  defaultSort: { key: "date", dir: "desc" },
  defaultSize: 50,
  roles: ROLES,
  rows: async () => (await import("../emails-review/data.ts")).loadReviewDocuments(),
};

export const EMAILS_REVIEW_TABLES = {
  "emails-open": mails("emails-open", "Mails that need action", "open"),
  "emails-forwarded": mails("emails-forwarded", "Forwarded mails", "forwarded"),
  "emails-all": mails("emails-all", "All logged mails", "all"),
  "emails-documents": DOCUMENTS,
};
