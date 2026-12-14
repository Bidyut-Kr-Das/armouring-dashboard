// The Marketing module's registers (docs/marketing/03-Developer-Guide.md §3): what a person may type into each table.
// One description per register drives the one entry form (app/marketing/edit) and the one save (lib/marketing/write.ts
// saveRecord). Table and column names reach SQL only from here. Pure.
import { EMD_MODES, EXPORT_FITS, PRICE_TYPES, PRODUCT_GROUPS, RESULTS, SOURCES, UNITS } from "./stages.ts";

export type FieldType = "text" | "long" | "number" | "int" | "date" | "bool" | "select" | "json";
export type FieldDef = { name: string; label: string; type: FieldType; options?: readonly string[]; required?: boolean; group?: string; /** Written by the sync only; not on the form. */ syncOnly?: boolean };
export type Values = Record<string, unknown>;
export type Register = {
  key: string;
  table: string;
  title: string;
  /** The page shown after a save. */
  back: string;
  fields: FieldDef[];
  /** Primary key column (default "id", a serial). */
  pk?: string;
  /** The key is given (another table's id): the first save creates the row. */
  upsert?: boolean;
  /** No "new" form: rows come from elsewhere (a sync, a bulk action). */
  noCreate?: boolean;
  /** Columns the system sets from the typed values; may throw to refuse the save. */
  derive?: (next: Values, old: Values | null, actor: string, today: string) => Values;
};

const t = (name: string, label: string, o: Partial<FieldDef> = {}): FieldDef => ({ name, label, type: "text", ...o });
const sel = (name: string, label: string, options: readonly string[], o: Partial<FieldDef> = {}): FieldDef => ({ name, label, type: "select", options, ...o });

export const CERT_STATUSES = ["Received", "Verification sent", "Verified", "Rejected"] as const;
export const REQUEST_STATUSES = ["To request", "Requested", "Reminder sent", "Received", "Refused", "Not reachable"] as const;
export const ACTION_AREAS = ["BG", "EMD", "Tender review", "Registration", "Tender search", "Post participation", "Costing", "Private enquiry", "AI development"] as const;
export const ACTION_STATUSES = ["Pending", "In progress", "Completed", "On hold"] as const;

const MONEY = "Dates and money";
const SUB = "Submission";
const RES = "Result";

export const REGISTERS: Record<string, Register> = {
  // §3.1, §3.10. Stage moves only through the stage flow, fit only through the QR check: neither is on the form.
  tender: {
    key: "tender",
    table: "mkt_tender",
    title: "Tender",
    back: "/marketing/tenders",
    fields: [
      sel("source", "Source", SOURCES, { required: true }),
      t("source_id", "ID in the source", { syncOnly: true }),
      t("nit_no", "Tender / NIT no. with date"),
      t("client_name", "Client"),
      t("client_id", "ERP customer code"),
      t("company", "Tender for (company)"),
      t("tender_type", "Type of tender"),
      t("work_description", "Name of work / item description", { type: "long" }),
      sel("product_group", "Product group", PRODUCT_GROUPS),
      t("quantity", "Quantity", { type: "number" }),
      sel("unit", "Unit", UNITS),
      t("country", "Country"),
      t("funding", "Funding (export)"),
      sel("export_fit", "Fit (export)", EXPORT_FITS),
      t("owner", "Owner"),
      t("document_link", "Tender document link"),
      t("last_submission_date", "Last date of submission", { type: "date", group: MONEY }),
      t("opening_date", "Tender opening date", { type: "date", group: MONEY }),
      t("tender_fee", "Tender fee", { type: "number", group: MONEY }),
      t("emd_amount", "EMD amount", { type: "number", group: MONEY }),
      t("estimated_cost", "Estimated cost", { type: "number", group: MONEY }),
      t("currency", "Currency", { group: MONEY }),
      t("bid_validity_days", "Bid validity (days)", { type: "int", group: MONEY }),
      t("contract_period_days", "Contract period (days)", { type: "int", group: MONEY }),
      sel("price_type", "Price type", PRICE_TYPES, { group: MONEY }),
      t("costing_attached", "Costing attached", { type: "bool", group: MONEY }),
      t("extraction", "Extraction", { type: "json", syncOnly: true }),
      t("submitted_on", "Submitted on", { type: "date", group: SUB }),
      sel("emd_mode", "EMD mode", EMD_MODES, { group: SUB }),
      t("emd_ref", "EMD reference", { group: SUB }),
      t("submission_mail_id", "Submission mail (Gmail id)", { group: SUB }),
      sel("result", "Result", RESULTS, { group: RES }),
      t("result_date", "Result date", { type: "date", group: RES }),
      t("our_price", "Our price", { type: "number", group: RES }),
      t("l1_price", "L1 price", { type: "number", group: RES }),
    ],
    // country, currency and result are NOT NULL with a default: an emptied box means the default.
    derive: (next) => ({
      ...("country" in next && next.country === null ? { country: "India" } : {}),
      ...("currency" in next && next.currency === null ? { currency: "INR" } : {}),
      ...("result" in next && next.result === null ? { result: "Awaiting" } : {}),
    }),
  },
  // §3.5, R7: the certificate itself comes from the tender executive database (performance_certificates); only its
  // source and verification are entered here. Verified = the signed-in person, today, with the method.
  cert: {
    key: "cert",
    table: "mkt_cert_verification",
    title: "Certificate verification",
    back: "/marketing/certificates",
    pk: "certificate_id",
    upsert: true,
    noCreate: true,
    fields: [
      t("issuer_name", "Issued by (name)"),
      t("issuer_designation", "Issuer's designation"),
      sel("received_via", "Received via", ["Email", "Courier", "Hand", "Portal"]),
      t("source_mail_id", "Mail it came with (Gmail id)"),
      sel("verification_status", "Verification status", CERT_STATUSES, { required: true }),
      t("verification_method", "How it was verified with the customer"),
    ],
    derive: (next, old, actor, today) => {
      if (next.verification_status !== "Verified") return { verified_by: null, verified_on: null };
      if (!next.verification_method) throw new Error("Verified needs how it was verified with the customer");
      return old?.verification_status === "Verified" ? {} : { verified_by: actor, verified_on: today };
    },
  },
  // §3.6
  "cert-request": {
    key: "cert-request",
    table: "mkt_cert_request",
    title: "Certificate request",
    back: "/marketing/certificates",
    fields: [
      t("party_name", "Customer", { required: true }),
      t("party_ref_no", "PO / party ref no."),
      t("item_schedule", "Product (item schedule)"),
      t("customer_contact", "Customer contact"),
      sel("status", "Status", REQUEST_STATUSES, { required: true }),
      t("requested_on", "Requested on", { type: "date" }),
      t("request_mail_id", "Request mail (Gmail id)"),
      t("reminder_count", "Reminders sent", { type: "int" }),
      t("last_reminder_on", "Last reminder on", { type: "date" }),
      t("owner", "Owner"),
    ],
    derive: (next) => ({
      ...("party_ref_no" in next && next.party_ref_no === null ? { party_ref_no: "" } : {}),
      ...("item_schedule" in next && next.item_schedule === null ? { item_schedule: "" } : {}),
      ...("reminder_count" in next && next.reminder_count === null ? { reminder_count: 0 } : {}),
    }),
  },
  // §3.14
  "export-buyer": {
    key: "export-buyer",
    table: "mkt_export_buyer",
    title: "Repeat buyer",
    back: "/marketing/export",
    fields: [
      t("country", "Country", { required: true }),
      t("utility", "Utility", { required: true }),
      t("last_purchase", "Last purchase"),
      t("last_tender_status", "Last tender status"),
      t("register_status", "Registration status"),
      t("link", "Link"),
      t("note", "Note", { type: "long" }),
    ],
  },
  // §3.15
  action: {
    key: "action",
    table: "mkt_action",
    title: "Action",
    back: "/marketing/actions",
    fields: [
      sel("area", "Area", ACTION_AREAS, { required: true }),
      t("action", "Action", { type: "long", required: true }),
      t("owner", "Owner"),
      t("amount_or_count", "Amount or count"),
      t("age_trigger", "Age trigger"),
      t("next_action", "Next action"),
      t("due_date", "Due date", { type: "date" }),
      sel("status", "Status", ACTION_STATUSES, { required: true }),
      t("management_note", "Management note", { type: "long" }),
    ],
  },
};

const CAST: Record<FieldType, string> = { text: "text", long: "text", select: "text", number: "numeric", int: "int", date: "date", bool: "boolean", json: "jsonb" };
export const castOf = (f: FieldDef) => CAST[f.type];

/** One typed value as its column takes it; "" is empty (null). Throws, naming the field, when it does not fit. */
export function coerceField(f: FieldDef, v: unknown): unknown {
  if (f.type === "bool") return v === true || v === "on" || v === "true";
  if (f.type === "json") return v == null ? null : JSON.stringify(v);
  const s = v == null ? "" : String(v).trim();
  if (s === "") return null;
  const bad = (what: string) => new Error(`${f.label}: ${what}`);
  switch (f.type) {
    case "number":
    case "int": {
      const n = Number(s.replace(/,/g, ""));
      if (!Number.isFinite(n) || (f.type === "int" && !Number.isInteger(n))) throw bad(f.type === "int" ? "a whole number is needed" : "a number is needed");
      return n;
    }
    case "date":
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(`${s}T00:00:00Z`))) throw bad("a date is needed");
      return s;
    case "select":
      if (!f.options!.includes(s)) throw bad(`"${s}" is not one of ${f.options!.join(", ")}`);
      return s;
    default:
      return s;
  }
}
