// The Marketing module's pages (MD mail 14-Dec-26, docs/marketing/03-Developer-Guide.md §2): label, summary and the
// shared tables each shows. No SQL here: the navigation bundles this file into the browser.
import type { IconName, SideItem } from "../nav.ts";

export type MarketingPanel = {
  /** A table of lib/tables/defs-marketing.ts. */
  table: string;
  note?: string;
  /** A row opens this register's form (lib/marketing/registers.ts). */
  edit?: string;
  /** "Add" opens this register's empty form; `preset` fills fields. */
  add?: { register: string; label: string; preset?: Record<string, string> };
  /** A row opens `${rowPath}/<id>` instead of a form. */
  rowPath?: string;
  /** Columns holding a link (a mail in Gmail). */
  links?: string[];
};
export type MarketingPage = { slug: string; label: string; icon: IconName; summary: string; /** The database table the page cannot do without. */ needs: string; migration: string; panels: MarketingPanel[] };

const M1 = "20261214130000_marketing";

export const MARKETING_PAGES: MarketingPage[] = [
  { slug: "tenders", label: "Tenders", icon: "file-text", needs: "mkt_tender", migration: M1,
    summary: "Every tender, domestic and export, with days left (red and amber by the rules), stage and QR fit. A row opens the tender.",
    panels: [{ table: "mkt-tenders", rowPath: "/marketing/tenders", add: { register: "tender", label: "Add tender" } }] },
  { slug: "certificates", label: "Certificates", icon: "trophy", needs: "mkt_cert_verification", migration: M1,
    summary: "Performance certificates on record with their source and verification, and the collection drive. Only a certificate verified with the customer can go with a bid.",
    panels: [
      { table: "mkt-certificates", edit: "cert", links: ["mail"], note: "A row opens its source and verification. The certificates themselves come from the tender executive database." },
      { table: "mkt-cert-requests", edit: "cert-request", links: ["mail"], add: { register: "cert-request", label: "Add request" },
        note: "One line per past supply (customer, PO, product) without a certificate. Nothing is sent from here: write the mail yourself and note its Gmail id on the line." },
    ] },
  { slug: "export", label: "Export", icon: "layers", needs: "mkt_tender", migration: M1,
    summary: "Live overseas tenders with days left and fit, and the repeat buyers to watch and register with.",
    panels: [
      { table: "mkt-export", rowPath: "/marketing/tenders", add: { register: "tender", label: "Add export tender", preset: { source: "Export" } } },
      { table: "mkt-export-buyers", edit: "export-buyer", add: { register: "export-buyer", label: "Add buyer" } },
    ] },
  { slug: "actions", label: "Action tracker", icon: "user-check", needs: "mkt_action", migration: M1,
    summary: "Management Action Tracker: area, action, owner, next action, due date and status. Kept here in place of the Google Sheet.",
    panels: [{ table: "mkt-actions", edit: "action", add: { register: "action", label: "Add action" } }] },
];

export const marketingPage = (slug: string) => MARKETING_PAGES.find((p) => p.slug === slug) ?? null;

/** The Marketing sidebar: home, the list pages, the rules. */
export const marketingSide = (): SideItem[] => [
  { label: "Marketing home", path: "/marketing", icon: "home", abs: true, exact: true },
  ...MARKETING_PAGES.map((p): SideItem => ({ label: p.label, path: `/marketing/${p.slug}`, icon: p.icon, abs: true })),
  { label: "Marketing rules", path: "/marketing/rules", icon: "book", abs: true },
];
