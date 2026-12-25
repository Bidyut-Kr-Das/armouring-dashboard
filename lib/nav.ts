// The app's navigation (user, 11-Dec-26: "business flow is the top navbar, sidebar is the sub process"). Level 1, the
// top bar: the order's stages (the Business Flow; no numbers, user 24-Dec-26), each a department with its own colours (app/departments.css). Level 2, the sidebar: the stage's sub-processes, each with its own
// sub-tabs under it. Level 3, a tab row on the page itself (components/dash/sidebar.tsx PageTabs): a sub-tab's own pages.
// A page is listed once. Paths are under /<plant> unless `abs` (Business Flow and admin pages are company-wide).
import type { PlantId } from "./plants.ts";
import { tenderSide } from "./tender/pages.ts";
import { marketingSide } from "./marketing/pages.ts";
import { tenderDeskSide } from "./tender-desk/pages.ts";
import { KHG_SECTIONS } from "./khg-unit/sections.ts";
import { DIST_SIDE } from "./dist/pages.ts";

/** Icon names the sidebar knows (components/dash/sidebar.tsx maps them to lucide icons). */
export type IconName =
  | "factory" | "users" | "cylinder" | "wrench" | "book" | "calendar" | "inbox" | "layers" | "home" | "trophy"
  | "timer" | "user-check" | "file-text" | "mail" | "file-signature" | "message" | "help" | "user-cog" | "card" | "history";

/**
 * A sidebar entry. `path` as SubTab's; with `query` it is active only with those search params. `href` replaces the
 * link built from path (e.g. to carry ?issue=). `children` are its sub-items.
 */
export type SideItem = {
  label: string;
  path: string;
  icon?: IconName;
  abs?: boolean;
  exact?: boolean;
  query?: Record<string, string>;
  href?: string;
  /** Waiting items, shown in red. */
  badge?: number;
  /** How many rows the entry holds, shown muted (a view's size). */
  count?: number;
  /** Set by the page when it knows (e.g. which card is shown); otherwise worked out from the URL. */
  current?: boolean;
  children?: SideItem[];
};
export type SubTab = { label: string; path: string; icon?: IconName; /** Only this page, not the pages under it. */ exact?: boolean; abs?: boolean; /** Not in any menu; its address and its right stay. */ hidden?: boolean; side?: SideItem[]; /** Opened by this page's grant: not a page to grant by itself (lib/access/pages.ts). */ of?: string };
export type StageKey = "marketing" | "purchase" | "enquiry" | "quotation" | "contract" | "mc" | "production" | "inspection" | "nomination" | "report" | "dispatch" | "sales" | "hr" | "legal" | "management" | "asset" | "settings";
export type Stage = { key: StageKey; label: string; subs: SubTab[] };

const CARDS_SIDE: SideItem[] = [
  { label: "Production Cards", path: "/cards/folder", icon: "layers" },
  { label: "Plan vs Actual", path: "/cards/plan-actual", icon: "timer" },
  { label: "Production", path: "/cards/production", icon: "factory" },
  { label: "Labour", path: "/cards/labour", icon: "users" },
  { label: "Drum requirement", path: "/cards/drum-requirement", icon: "cylinder" },
  { label: "Drum assembly", path: "/cards/drum-assembly", icon: "wrench" },
  { label: "Card 1 rules", path: "/cards/rules", icon: "book" },
];
/** Cable mfg unit new (MD's Kharagpur expansion brief "Cable Manufacturing unit New", 14-Dec-26): one page per sub-head. */
const KHG_UNIT_SIDE: SideItem[] = KHG_SECTIONS.map((x) => ({ label: x.label, path: `/khg-unit/${x.slug}`, icon: x.icon }));
const CLUB_SIDE: SideItem[] = [
  { label: "Plan", path: "/club-run", icon: "calendar", exact: true },
  { label: "New orders", path: "/club-run/inbox", icon: "inbox" },
  { label: "Lots & orders", path: "/club-run/lots", icon: "layers" },
  { label: "Rules", path: "/club-run/rules", icon: "book" },
];
/** Drum purchase (guide 6.2): the requirement board, requisitions with approval, and the masters. */
const DRUM_SIDE: SideItem[] = [
  { label: "Requirement", path: "/drum-purchase", icon: "cylinder", exact: true },
  { label: "Requisitions", path: "/drum-purchase/requisitions", icon: "inbox" },
  { label: "Production entry", path: "/drum-purchase/production", icon: "factory" },
  { label: "Wrong entries", path: "/drum-purchase/flags", icon: "help" },
  { label: "Masters", path: "/drum-purchase/masters", icon: "book" },
];
/** Purchase > Packing material: drum material from order to receipt (guide of 23-Dec-26), in the order the work goes. */
const DRUM_ORDER_SIDE: SideItem[] = [
  { label: "Drum orders to place", path: "/purchase/packing-material/drum/to-order", icon: "inbox", abs: true },
  { label: "Drum order tracker", path: "/purchase/packing-material/drum", icon: "cylinder", abs: true, exact: true },
  { label: "Drum receipts", path: "/purchase/packing-material/drum/receipts", icon: "layers", abs: true },
];
/** The Business Flow overview pages; each stage's own flow page is in that stage. */
const FLOW_SIDE: SideItem[] = [
  { label: "Flow home", path: "/flow", icon: "home", abs: true, exact: true },
  { label: "Profit by order", path: "/flow/profit", icon: "trophy", abs: true },
  { label: "Response time", path: "/flow/response", icon: "timer", abs: true },
  { label: "Who holds what", path: "/flow/accountability", icon: "user-check", abs: true },
];
/** Admin pages (signed-in admins only, proxy.ts), in Settings; Page access is the developers' alone. Each is its own page key. */
const ADMIN_PAGES: SubTab[] = [
  { label: "Feedback", path: "/admin/feedback", icon: "message", abs: true },
  { label: "Unanswered questions", path: "/admin/assistant", icon: "help", abs: true },
  { label: "Users", path: "/admin/users", icon: "user-cog", abs: true },
  { label: "Usage log", path: "/admin/usage", icon: "history", abs: true },
  { label: "WhatsApp log", path: "/admin/whatsapp", icon: "message", abs: true },
  { label: "Page status", path: "/admin/page-status", icon: "file-text", abs: true },
  { label: "Page access", path: "/dev/access", icon: "user-check", abs: true },
].map((t) => ({ ...t, of: t.path }) as SubTab);
/** The masters by group; the quotation tools among them are daily work, not settings: they stay in Quotation (/masters keeps their access). */
const MASTERS = tenderSide("masters");
const QUOTATION_TOOLS = MASTERS.find((g) => g.label === "Quotation tools")!;

const flow = (label: string, path: string): SubTab => ({ label, path, abs: true, icon: "trophy" });

/** The stages for one plant: the same for every plant (user, 12-Dec-26) except Cable mfg unit new, Kharagpur only (user, 14-Dec-26); a plant's extra pages (lib/plants.ts) are hidden, reachable by URL. */
export const stages = (plant: PlantId): Stage[] => [
  // Before an enquiry: tender to bid (MD mail 14-Dec-26, Marketing module; Developer Guide §2: placed before Enquiry).
  { key: "marketing", label: "Marketing", subs: [{ label: "Marketing desk", path: "/marketing", abs: true, icon: "file-text", side: marketingSide() }, { label: "Tender desk", path: "/tender-desk", abs: true, icon: "inbox", side: tenderDeskSide() }, { ...flow("Tender flow", "/flow/tenders"), hidden: true } /* a copy of Tender desk (user, 25-Dec-26) */,
    // WhatsApp contacts of every party, Laser, GMD and others (user, 16-Dec-26); a tab of its own until 24-Dec-26.
    { label: "Contacts", path: "/contacts", abs: true, icon: "users" }] },
  // Purchase (user, 16-Dec-26): its own stage before an enquiry. Packing material > Drum (user, 22-Dec-26): the drum
  // material PO lines with GRN pending and their escalation (MD brief, 22-Dec-26).
  // shortcut: one sub-process, so its page key stays /purchase and the grants given on it keep working; give Packing
  // material its own path (with a page_access migration) when a second sub-process comes.
  { key: "purchase", label: "Purchase", subs: [{ label: "Packing material", path: "/purchase", abs: true, icon: "layers", side: DRUM_ORDER_SIDE }] },
  { key: "enquiry", label: "Enquiry", subs: [{ label: "Enquiry desk", path: "/enquiry", abs: true, icon: "inbox", side: tenderSide("enquiry") }, { label: "Standard CSD", path: "/enquiry/standard-csd", abs: true, of: "/enquiry", icon: "layers" }, { label: "Type test reports", path: "/enquiry/type-test-reports", abs: true, of: "/enquiry", icon: "file-text" }, flow("Enquiry flow", "/flow/enquiries"), { label: "Order mails", path: "/factory/mails", icon: "mail" },
    // The mail triage log and the documents saved from mails (Puja, 17-Dec-26): admins and developers only.
    { label: "Emails review", path: "/emails-review", abs: true, icon: "mail" }] },
  { key: "quotation", label: "Quotation", subs: [{ label: "Quotation desk", path: "/quotation", abs: true, icon: "file-signature", side: tenderSide("quotation") }, flow("Quotation flow", "/flow/quotations"), { label: "Stage cost", path: "/factory/cost", icon: "trophy" },
    ...QUOTATION_TOOLS.children!.map((t): SubTab => ({ label: t.label, path: t.path, abs: true, icon: t.icon, of: "/masters" }))] },
  {
    key: "contract",
    label: "Contract",
    subs: [
      { label: "Contract desk", path: "/contract", abs: true, icon: "file-signature", side: tenderSide("contract") },
      flow("Contract flow", "/flow/contracts"),
      { label: "Orders", path: "/factory/orders", icon: "card" },
      { label: "Ordered items", path: "/factory/items", icon: "layers" },
      { label: "Drawings", path: "/factory/drawings", icon: "file-text" },
    ],
  },
  {
    key: "mc",
    label: "MC",
    subs: [
      { label: "MC to production order", path: "/factory/mc", icon: "file-text" },
      // Moved from the Contract desk (user, 23-Dec-26); the address and the access stay the Contract desk's. Inspection offers too, under 6.
      { label: "Manufacturing clearance", path: "/contract/mc", abs: true, of: "/contract", icon: "file-text" },
      { label: "BOM checks", path: "/factory/bom", icon: "book" },
    ],
  },
  {
    key: "production",
    label: "Production",
    subs: [
      { label: "Cards", path: "/cards", icon: "card", side: CARDS_SIDE },
      { label: "Club & Run", path: "/club-run", icon: "calendar", side: CLUB_SIDE },
      { label: "Drum purchase", path: "/drum-purchase", icon: "cylinder", side: DRUM_SIDE },
      { label: "PPC", path: "/ppc", icon: "layers" },
      { label: "Material in", path: "/factory/material", icon: "inbox" },
      { label: "Steel to bobbin", path: "/factory/steel", icon: "cylinder" },
      { label: "Factory home", path: "/factory", icon: "home", exact: true },
      // Kharagpur's expansion brief: Kharagpur only (user, 14-Dec-26).
      ...(plant === "kgp" ? [{ label: "Cable mfg unit new", path: "/khg-unit", icon: "factory", side: KHG_UNIT_SIDE } satisfies SubTab] : []),
    ],
  },
  // After production: inspection call, nomination, inspection report (user, 14-Dec-26).
  { key: "inspection", label: "Inspection call", subs: [{ label: "Offers to raise", path: "/factory/offers", icon: "user-check" }, { label: "Inspection offers", path: "/contract/inspection-offers", abs: true, of: "/contract", icon: "file-text" }] },
  { key: "nomination", label: "Nomination", subs: [{ label: "Cut-section", path: "/factory/samples", icon: "layers" }] },
  { key: "report", label: "Inspection report", subs: [{ label: "Inspection to DI", path: "/factory/di", icon: "file-text" }] },
  { key: "dispatch", label: "Dispatch instruction", subs: [{ label: "Logistics", path: "/logistics", abs: true, icon: "calendar", side: [...tenderSide("logistics"), { label: "Rate chart", path: "/logistics/rate-chart", icon: "file-text", abs: true }] }] }, // Rate chart: the transporter delivery log (user, 16-Dec-26)
  { key: "sales", label: "Sales", subs: [{ label: "Sales desk", path: "/sales", abs: true, icon: "trophy", side: tenderSide("sales") },
    // EPC projects: the Invoice → Payment follow-up end of the flow (MD mail 14-Dec-26; docs/distribution-projects).
    { label: "Distribution projects", path: "/dist", abs: true, icon: "layers", side: DIST_SIDE }] }, // Supply history, moved from Masters (user, 23-Dec-26)
  // Departments beside the order's flow (user, 24-Dec-26; were Company pages). The page keys, so the grants, are unchanged.
  // HR (user, 21-Dec-26): Laser's candidates and their conversations.
  { key: "hr", label: "HR", subs: [{ label: "Recruitment", path: "/hr", abs: true, icon: "user-check" }] },
  // Legal (MD, 21-Dec-26): the cases and their action cards; opened only by people given it by name.
  { key: "legal", label: "Legal", subs: [{ label: "Legal cases", path: "/legal", abs: true, icon: "book", side: [
    { label: "Legal desk", path: "/legal/desk-view", icon: "home", abs: true },
    { label: "Subjects", path: "/legal", icon: "file-text", abs: true, exact: true },
    { label: "Action cards", path: "/legal/cards", icon: "inbox", abs: true },
  ] }] },
  // Management (user, 22-Dec-26): the MD's own pages. Meeting is his Meeting Board (lib/meeting/board.ts); given to no role, opened by his login and, to debug it, the developers (user, 23-Dec-26).
  { key: "management", label: "Management", subs: [{ label: "Meeting", path: "/management", abs: true, icon: "calendar" }] },
  { key: "asset", label: "Asset", subs: [{ label: "Car maintenance", path: "/asset", abs: true, icon: "wrench", side: tenderSide("asset") }] },
  // Settings (user, 24-Dec-26): what every department uses and only the admin and the developers set; shown to them alone (visibleStages).
  { key: "settings", label: "Settings", subs: [
    { label: "Masters", path: "/masters", abs: true, icon: "book", side: MASTERS.filter((g) => g !== QUOTATION_TOOLS) },
    { label: "Escalation matrix", path: "/masters/escalation", abs: true, of: "/masters", icon: "user-check" }, // a root master (user, 23-Dec-26)
    { label: "Connectors", path: "/connectors", icon: "layers" },
    ...ADMIN_PAGES,
  ] },
];

/** The type every nav link gives its page switch, which makes it fade (app/layout.tsx). */
export const NAV = ["nav"];

/** Company-wide pages that belong to no department: the Company row of the department panel (user, 24-Dec-26; the others moved into their stage). Their sidebar is their own pages. */
export const SIDE_TABS: SubTab[] = [
  { label: "Flow overview", path: "/flow", abs: true, side: FLOW_SIDE },
];

type Place = { path: string; abs?: boolean; exact?: boolean };
const under = (at: string, path: string, exact?: boolean) => (exact ? at === path : at === path || at.startsWith(`${path}/`));
/** Where a tab or sidebar entry points. Cards opens on the production card. */
export const pathOf = (plant: PlantId, t: { path: string; abs?: boolean }) => (t.abs ? t.path : `/${plant}${t.path === "/cards" ? "/cards/production" : t.path}`);
const matches = (plant: PlantId, pathname: string, t: Place) =>
  t.abs ? under(pathname, t.path, t.exact) : (pathname === `/${plant}` || pathname.startsWith(`/${plant}/`)) && under(pathname.slice(plant.length + 1) || "/", t.path, t.exact);

/** The stage and sub-tab a path belongs to; the longest matching sub-tab wins. */
export function locate(plant: PlantId, pathname: string): { stage: Stage | null; sub: SubTab | null } {
  let best: { stage: Stage; sub: SubTab } | null = null;
  for (const stage of stages(plant))
    for (const sub of stage.subs) if (matches(plant, pathname, sub) && (!best || sub.path.length > best.sub.path.length)) best = { stage, sub };
  return best ?? { stage: null, sub: null };
}

/** The Company page a path belongs to, when no stage holds it (/flow/enquiries is stage 1, /flow/profit the overview). */
export const sideTabOf = (plant: PlantId, pathname: string) => (locate(plant, pathname).stage ? null : SIDE_TABS.find((t) => matches(plant, pathname, t)) ?? null);

/** May the reader open this page (lib/access/pages.ts: a page's key is its path)? The nav shows only those. */
export type MayOpen = (key: string) => boolean;
const ALL: MayOpen = () => true;

/** The stages the reader may open: each keeps the pages they may open; a stage with none is left out. Settings needs the admin's own page (Users) too. */
export const visibleStages = (plant: PlantId, may: MayOpen = ALL) =>
  stages(plant).flatMap((s) => {
    if (s.key === "settings" && !may("/admin/users")) return [];
    const subs = s.subs.filter((t) => !t.hidden && may(t.of ?? t.path));
    return subs.length ? [{ ...s, subs }] : [];
  });
export const visibleSideTabs = (may: MayOpen = ALL) => SIDE_TABS.filter((t) => may(t.path));

/** The sidebar for a path: the stage's sub-processes with their sub-tabs under them, or null (no sidebar drawn). */
export function sideFor(plant: PlantId, pathname: string, may: MayOpen = ALL): SideItem[] | null {
  const { stage } = locate(plant, pathname);
  if (stage) return visibleStages(plant, may).find((s) => s.key === stage.key)?.subs.map(({ side, ...s }) => ({ ...s, children: side })) ?? null;
  return sideTabOf(plant, pathname)?.side ?? null;
}

/** Is a sidebar entry the page shown? Entries with `query` need those params too; the longest path wins among siblings. */
export const sideActive = (plant: PlantId, pathname: string, search: URLSearchParams, i: SideItem) =>
  matches(plant, pathname, i) && Object.entries(i.query ?? {}).every(([k, v]) => search.get(k) === v);

/** Where a stage tab leads: its first sub-tab. */
export const stageHref = (plant: PlantId, stage: Stage) => pathOf(plant, stage.subs[0]);
export const subHref = pathOf;

/** The same page on another plant, or that plant's Club & Run when the page is the first plant's own. */
export function samePageOn(target: PlantId, from: PlantId, pathname: string) {
  const rest = pathname.slice(from.length + 1);
  const { sub } = locate(target, `/${target}${rest}`);
  return sub && !sub.abs ? `/${target}${rest}` : `/${target}/club-run`;
}

export type SideExtra = Record<string, Partial<Pick<SideItem, "badge" | "count" | "children" | "href" | "current">>>;

/** The page's counts and sub-items on the configured entries. A page's own children are taken as given: views share their parent's path, so expanding them again never ends. */
export function withExtra(items: SideItem[] | null, extra: SideExtra): SideItem[] | null {
  const add = (i: SideItem): SideItem => ({ ...i, ...extra[i.path], children: extra[i.path]?.children ?? i.children?.map(add) });
  return items?.map(add) ?? null;
}
