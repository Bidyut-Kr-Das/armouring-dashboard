// People who work only on the enquiries allocated to them (user, 17-Dec-26): they open the Enquiry desk, see their own dockets there, and nothing
// about costing. Checked on the server everywhere: pages and page APIs (auth.ts), tables (lib/tables/own.ts), a docket, its files and its documents.
// It is an allow list: a page, table or column added later stays closed to them until it is named here. Pure.

/** Sign-in email -> the name in "Allocated To". To add a person: one line here (and an account: /signup or Google sign-in). */
export const OWN_DOCKETS: Readonly<Record<string, string>> = {
  "laserentry.eight@gmail.com": "PRITIKANA",
  "laserentry.twelve@gmail.com": "TASHMITA",
  "laserentry.two@gmail.com": "RITWICK",
  // AKASH: no account yet
};
export const ownNameOf = (email: string | null | undefined): string | null => OWN_DOCKETS[email?.trim().toLowerCase() ?? ""] ?? null;

/** Their only page, with its edits (the list's editable cells; what each may change is still its role's). */
/** With the document column sets (lib/access/columns.ts): GTP, CSD and drum drawing always (Puja, 18-Dec-26), never costing, whatever is saved on /dev/access. */
export const OWN_SETS = { "col:gtp": "read", "col:csd": "read", "col:dd": "read" } as const;
export const ownPages = (saved: Record<string, "read" | "write">): Record<string, "read" | "write"> =>
  ({ ...Object.fromEntries(Object.entries(saved).filter(([k]) => (k.startsWith("col:") && k !== "col:costing") || k.startsWith("part:"))), ...OWN_SETS, ...OWN_PAGES });
export const OWN_PAGES = { "/enquiry": "write" } as const;
const PATHS = [/^\/enquiry$/, /^\/enquiry\/enquiries$/, /^\/enquiry\/docket\/[^/]+$/, /^\/enquiry\/(standard-csd|type-test-reports)$/,
  /^\/api\/enquiry\/(attachment|csd|standard-csd|item-doc|gtp-view|gtp-mail)$/, /^\/api\/gtp\/(auto|real|preview|compare)(\/|$)/];
/** May they open this page or page API? */
export const ownMayOpen = (pathname: string) => PATHS.some((p) => p.test(pathname));
/** API routes that check this reader themselves (each table: lib/tables/own.ts) or belong to signing in. Every other API route is closed to them. */
const SELF_CHECKED = [/^\/api\/tables\//, /^\/api\/auth\//, /^\/api\/health$/];
export const ownMayCall = (pathname: string) => ownMayOpen(pathname) || SELF_CHECKED.some((p) => p.test(pathname));

/** The tables they read -> the column that holds the docket; null = no docket in it, read whole (the standard documents); BY_RECORD = one GTP
 *  record's rows, the record named by the table's scope key. */
export const BY_RECORD = "(record)";
export const OWN_TABLES: Readonly<Record<string, string | null>> = {
  "tq-enquiries": "docketNumber", "tq-item-docs": "docket", "tq-docket-attachments": "docket", "tq-status-history": "docket", "tq-item-compare": "docket", "tq-items": "docket", "tq-no-erp-code": "docket", "tq-pv-terms": "docket", "tq-enquiry-mails": "enquiry",
  "gtp-compare-rows": BY_RECORD, "gtp-auto-values": BY_RECORD, "standard-csd": null, "type-test-reports": null,
};
/** Costing on the tables they do read: our cost, rates, drafted prices, the costing comparison, and "attachment" (the stored costing sheet, lib/tender/attachment.ts). */
export const COSTING_COLUMNS: ReadonlySet<string> = new Set(["priceMove", "priceMoveNote", "priceMoveStep", "aluminiumRate", "copperRate", "rawMaterials", "cvaValue", "linePrice", "linePriceList", "aiCosting", "aiCostingNote", "teamCosting", "teamCostingNote",
  "costingGap", "costingDiff", "notCostedWhy", "priceExGst", "vaPct",
  "attachment"]);
/** A costing sheet among a docket's files, by its name. */
export const COSTING_FILE = "(cost|(^|[^a-z])bom([^a-z]|$)|rate[ _-]*(sheet|calc))";
/** SQL: a costing file that names another docket's number (Puja, 18-Dec-26: a docket shows only its own costings, each revision with its date).
 *  `f` the file name, `d` the docket number (ENQ-22325-25-26 -> 22325; five digits, so a year is not taken for one). A costing file with no docket number in its name stays. */
export const otherDocketCosting = (f: string, d: string) =>
  `(${f} ~* '${COSTING_FILE}' AND ${f} ~ '(^|[^0-9])[0-9]{5}([^0-9]|$)' AND ${f} !~ ('(^|[^0-9])' || coalesce(substring(${d} FROM '[0-9]{5}'), 'x') || '([^0-9]|$)'))`;
export const isCostingFile = (name: string | null | undefined) => new RegExp(COSTING_FILE, "i").test(name ?? "");
/** A costing field of the enquiry sheet, by its label. */
export const isCostingField = (label: string) =>
  /cost|\brates?\b|\bcva\b|interest|intt|margin|\bprof(it)?\b|value ad|\bbom\b|commission|insp%|ttr charges|\blg ?%|firm %|\bmfg\b|freight|extra consumption|price(?! basis)/i.test(label);
