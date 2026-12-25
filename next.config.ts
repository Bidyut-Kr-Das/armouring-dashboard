import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
  // Opening the dev server from this machine's LAN address keeps hot reload working.
  allowedDevOrigins: ["192.168.1.200", "192.168.1.123"],
  // @sparticuz/chromium finds its compressed browser at run time, so the trace misses it and the card PDF fails on Vercel.
  // Keys use * for the plant: Turbopack reads "[plant]" as a character class, so "/[plant]/cards/pdf" never matched (14-Dec-26).
  // GTP (lib/gtp): the DOCX and PDF read their templates and images from templates/gtp at run time, and the route can print a PDF.
  outputFileTracingIncludes: {
    "/*/cards/pdf": ["./node_modules/@sparticuz/chromium/bin/**"],
    "/*/cards/zip": ["./node_modules/@sparticuz/chromium/bin/**"],
    "/api/enquiry/csd": ["./node_modules/@sparticuz/chromium/bin/**"],
    "/api/enquiry/standard-csd": ["./node_modules/@sparticuz/chromium/bin/**"],
    "/api/enquiry/item-doc": ["./node_modules/@sparticuz/chromium/bin/**"],
    "/api/enquiry/gtp-view": ["./node_modules/@sparticuz/chromium/bin/**"],
    "/api/contract/gtp-view": ["./node_modules/@sparticuz/chromium/bin/**"],
    "/api/enquiry/gtp-mail": ["./node_modules/@sparticuz/chromium/bin/**", "./templates/gtp/**"],
    // Meeting Board: its page is read from templates/meeting-board at run time (lib/meeting/board.ts).
    "/management/meeting/board": ["./templates/meeting-board/**"],
    "/api/gtp/generate": ["./node_modules/@sparticuz/chromium/bin/**", "./templates/gtp/**"],
  },
  // Club & Run is the dashboard now; the old machine dashboard is retired and its URLs land there.
  async redirects() {
    return [
      // "/" is not here: proxy.ts sends it to the reader's first page (lib/access/pages.ts firstPage).
      { source: "/dashboard/:path*", destination: "/kgp/club-run", permanent: false },
      // Before the plants shared one app, Kharagpur's pages had no plant in the URL: old links and bookmarks still open.
      ...["club-run", "cards", "ppc", "connectors"].map((p) => ({ source: `/${p}/:path*`, destination: `/kgp/${p}/:path*`, permanent: false })),
      // Addresses that only send on to their first page. Here, never a page.tsx that calls redirect(): while a page redirects, Next
      // draws nothing, and the whole screen went black for a second (user, 25-Dec-26). tests/nav.test.ts checks the targets.
      ...Object.entries({
        "/masters": "/masters/rates",
        "/enquiry": "/enquiry/enquiries",
        "/enquiry/mails": "/enquiry/enquiries", // a docket's mails are in its row's dropdown on Enquiries (user, 15-Dec-26)
        "/enquiry/new": "/enquiry/enquiries", // the "New enquiry" dialog there (user, 15-Dec-26)
        "/quotation": "/quotation/history",
        "/contract": "/contract/sales-contract",
        "/logistics": "/logistics/ready",
        "/sales": "/sales/supply-history",
        "/asset": "/asset/cars",
        "/hr": "/hr/recruitment",
        "/management": "/management/meeting",
        "/purchase": "/purchase/packing-material/drum",
        "/tender-desk": "/tender-desk/find",
        "/:plant(kgp|dhulagori)": "/:plant/club-run",
        "/:plant(kgp|dhulagori)/cards": "/:plant/cards/production",
        "/:plant(kgp|dhulagori)/khg-unit": "/:plant/khg-unit/capital-goods",
      }).map(([source, destination]) => ({ source, destination, permanent: false })),
      // GRN pending was a Drum purchase page for a few hours on 22-Dec-26; it is Purchase > Packing material > Drum.
      { source: "/:plant(kgp|dhulagori)/drum-purchase/grn", destination: "/purchase/packing-material/drum", permanent: false },
      // Supply history moved from Masters to 10 Sales (user, 23-Dec-26).
      { source: "/masters/supply-history", destination: "/sales/supply-history", permanent: false },
    ];
  },
  // Tender desk (user, 18-Dec-26): the workers (tender-agent, tender-automation) and the scheduler call the tender executive
  // dashboard's paths. They keep working here with only the domain changed: each one lands on its port under /api/tender-desk.
  // Exact names only: our own /api/webhook/erp, /api/sync/* and /api/mcp are not touched.
  async rewrites() {
    const webhooks = "tenders|automation|parsing|ingestion|intelligence|ai-relevance|feedback|result|performance-certificate";
    const jobs = "sync-dockets|sync-bom|sync-cont-dump|sync-costing-smartsheet|sync-quotation|sync-to-merged|refresh-all|upload-result";
    return [
      { source: `/api/webhook/:name(${webhooks})`, destination: "/api/tender-desk/webhook/:name" },
      { source: `/api/:job(${jobs})`, destination: "/api/tender-desk/:job" },
      { source: "/api/sync/nic", destination: "/api/tender-desk/sync/nic" },
      { source: "/api/reminder/costing-sheet", destination: "/api/tender-desk/reminder/costing-sheet" },
      { source: "/api/notification/:type", destination: "/api/tender-desk/notification/:type" },
      { source: "/api/external/gtp", destination: "/api/tender-desk/external/gtp" },
      { source: "/api/external", destination: "/api/tender-desk/external" },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
