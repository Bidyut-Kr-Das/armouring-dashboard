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
    "/api/gtp/generate": ["./node_modules/@sparticuz/chromium/bin/**", "./templates/gtp/**"],
  },
  // Club & Run is the dashboard now; the old machine dashboard is retired and its URLs land there.
  async redirects() {
    return [
      // "/" is not here: proxy.ts sends it to the reader's first page (lib/access/pages.ts firstPage).
      { source: "/dashboard/:path*", destination: "/kgp/club-run", permanent: false },
      // Before the plants shared one app, Kharagpur's pages had no plant in the URL: old links and bookmarks still open.
      ...["club-run", "cards", "ppc", "connectors"].map((p) => ({ source: `/${p}/:path*`, destination: `/kgp/${p}/:path*`, permanent: false })),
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
