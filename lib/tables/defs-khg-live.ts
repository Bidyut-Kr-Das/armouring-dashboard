// Cable mfg unit new – tables read live from the Capital Goods sheet (not the synced khg schema).
// "khg-new-vendors" (MD 17-Dec-26): the Purchase manager's new vendors as ONE table with a Category column – vendors
// entered in a vendor tab in the last 14 days, and every vendor found by the website's auto search, with the MD's
// Use / Don't use (the search itself runs only on the backend). The sheet reader is loaded inside rows(), so nothing
// of googleapis comes into code that imports the table list.
import type { RowsTableDef } from "./defs.ts";
// Same readers as the Capital goods purchase tables (lib/tables/defs-khg.ts KHG_PURCHASE_ROLES).
const ROLES = ["admin", "director", "capgoods"] as const;

const NEW_VENDORS: RowsTableDef = {
  name: "khg-new-vendors",
  title: "New vendors",
  columns: [
    { key: "id", label: "Id", kind: "text", hidden: true },
    { key: "search", label: "Search", kind: "text", hidden: true },
    { key: "added", label: "Date of search / entry", kind: "day" },
    {
      key: "decision",
      label: "MD decision",
      kind: "text",
      tones: {
        "Waiting for MD": "warning",
        Use: "good",
        "Don't use": "critical",
        "In vendor sheet": "neutral",
      },
    },
    { key: "category", label: "Category", kind: "text" },
    { key: "company", label: "Company", kind: "text" },
    {
      key: "existing",
      label: "Existing vendor?",
      kind: "text",
      tones: { "Existing vendor": "accent", New: "neutral" },
    },
    { key: "erp", label: "ERP party (code)", kind: "text" },
    { key: "country", label: "Country", kind: "text" },
    { key: "location", label: "City / State", kind: "text" },
    { key: "kind", label: "Maker or trader", kind: "text" },
    { key: "what", label: "What they make", kind: "text" },
    { key: "phone", label: "Phone", kind: "text" },
    { key: "email", label: "Email", kind: "text", copy: true },
    { key: "website", label: "Website", kind: "text", link: true },
    { key: "source", label: "Source", kind: "text", link: true },
    { key: "by", label: "Found by", kind: "text" },
  ],
  defaultSort: { key: "added", dir: "desc" },
  defaultSize: 50,
  roles: ROLES,
  rows: async () => {
    const { loadNewVendors } = await import("../khg/new-vendors.ts");
    return loadNewVendors();
  },
};

export const KHG_LIVE_TABLES = { "khg-new-vendors": NEW_VENDORS };
