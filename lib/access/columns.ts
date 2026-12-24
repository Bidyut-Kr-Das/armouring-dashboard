// Column access (user, 18-Dec-26): the costing, GTP, CSD and drum drawing columns of the Enquiry desk are each given per person
// on /dev/access, like a page; nobody has one until a developer gives it; the admin and a developer have all (user, 18-Dec-26). A set covers its columns
// (auto, real, compare), the files of that kind among a docket's attachments, the tables its cells open and the APIs they call.
// Checked on the server: tables (lib/tables/own.ts), the file link (lib/tender/own.ts), page APIs (auth.ts). Pure.
import { COSTING_FILE } from "./own-dockets.ts";
import { fullAccess } from "./roles.ts";

export type ColumnSet = {
  /** The grant's key in page_access: not a URL, so no page path can match it. */
  key: string; label: string;
  /** Its columns on the tables of COLUMN_TABLES, by column key. */
  column: RegExp;
  /** Its files among a docket's attachments, by name (Postgres regex, matched case-blind). */
  file: string;
  /** Tables only its cells open: closed whole without the grant. */
  tables: string[];
  apis: string[];
};
export const CSD_FILE = "(\\mcsd\\M|cross[ ._-]?section)", DD_FILE = "drum";
export const COLUMN_SETS: ColumnSet[] = [
  { key: "col:costing", label: "Costing: auto, real, compare, CVA, rates, prices and the costing attachments", column: /costing|^attachment$|^notCostedWhy$/i, file: COSTING_FILE,
    tables: ["tq-costing-diff", "tq-costing-sheets"], apis: ["/api/enquiry/costing-compare", "/api/enquiry/cost-run", "/api/enquiry/price-move"] }, // and every other costing figure: COSTING_COLUMNS (lib/tables/own.ts), the docket page (user, 18-Dec-26)
  { key: "col:gtp", label: "GTP: auto, real, compare and the GTP files", column: /gtp|^sunil/i, file: "(gtp|guaranteed|technical.?particular)",
    tables: ["gtp-compare-rows", "gtp-auto-values"], apis: ["/api/gtp", "/api/enquiry/gtp-view", "/api/enquiry/gtp-mail"] },
  // /api/enquiry/csd draws both CSDs and drum drawings: it asks for the set of the drawing's own kind (kindSet)
  { key: "col:csd", label: "CSD: auto, real, compare and the CSD files", column: /csd/i, file: CSD_FILE, tables: [], apis: [] },
  { key: "col:dd", label: "Drum drawing: auto, real, compare and the drum drawing files", column: /^dd|Dd/, file: DD_FILE, tables: [], apis: [] },
];
/** The tables whose columns are taken out by `column`; a docket's files are filtered wherever they are listed. */
export const COLUMN_TABLES = ["tq-enquiries", "tq-items", "tq-item-docs", "tq-sales-contract"];

type Reader = { role?: string | null; pages?: Record<string, unknown> | null } | null | undefined;
/** A docket's two parts, cable (C) and conductor (CO) (lib/tender/part.ts): each given per person on /dev/access like a column set (user, 24-Dec-26);
 *  one, both or neither. Nobody has one until a developer gives it; the admin and a developer have both. */
export const PART_GRANTS = [{ key: "part:C", part: "C", label: "Cable sub-docket (C): its badge, window, Status and Allocated To" }, { key: "part:CO", part: "CO", label: "Conductor sub-docket (CO): its badge, window, Status and Allocated To" }] as const;
/** The one part of a person given only one (user, 24-Dec-26: with only C given, only the dockets with cable lines and only their cable lines are his to see: no conductor docket, no docket without items, no undecided line; a docket of both kinds is read as its cable part);
 *  null for a person given both or neither, who reads every docket whole. */
export const onlyPart = (user: Reader): "C" | "CO" | null => { const given = partsOf(user); return given.length === 1 ? given[0] : null; };
export function partsOf(user: Reader): ("C" | "CO")[] { return PART_GRANTS.filter((g) => fullAccess(user?.role) || !!user?.pages?.[g.key]).map((g) => g.part); }
/** The sets this reader has not been given. */
export const closedSets = (user: Reader): ColumnSet[] => (fullAccess(user?.role) ? [] : COLUMN_SETS.filter((s) => !user?.pages?.[s.key]));
export const hasColumns = (user: Reader, key: string) => !closedSets(user).some((s) => s.key === key);
/** One regex for every file kind closed to the reader; "" when none is. */
export const closedFiles = (sets: ColumnSet[]) => (sets.length ? `(${sets.map((s) => s.file).join("|")})` : "");
/** A page API the reader's column sets close to him (the scheduler's /api/gtp/docket has no reader and is not asked). */
export const closedApi = (user: Reader, pathname: string) =>
  closedSets(user).some((s) => s.apis.some((a) => pathname === a || pathname.startsWith(`${a}/`)));
/** The set a document kind of an item line belongs to (/api/enquiry/item-doc, /api/enquiry/csd). */
export const kindSet = (kind: unknown) => ({ GTP: "col:gtp", CSD: "col:csd", DD: "col:dd" })[String(kind)] ?? null;
