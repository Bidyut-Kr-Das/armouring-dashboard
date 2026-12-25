import { int } from "@/lib/format";

// Made-up rows for the demo pages; read by the server page (counts) and the client table.

export type DemoRow = { no: string; party: string; item: string; qty: number; due: string; status: string };
const PARTIES = ["Eastern Grid Corp", "Coastal Rail Projects", "Northfield Power", "Riverside Utilities", "Hillview Infra"];
const ITEMS = ["3C x 240 sqmm XLPE", "4C x 95 sqmm XLPE", "1C x 630 sqmm XLPE", "3.5C x 185 sqmm PVC"];
const STATUSES = ["Open", "Open", "Done", "Open", "Waiting", "Done", "Open", "Late", "Done", "Waiting", "Open"];
export const ROWS: DemoRow[] = Array.from({ length: 180 }, (_, i) => ({
  no: `S-${1001 + i}`,
  party: PARTIES[i % 5],
  item: ITEMS[(i * 3) % 4],
  qty: ((i * 37) % 240) / 10 + 1,
  due: `2026-12-${String((i % 28) + 1).padStart(2, "0")}`,
  status: STATUSES[(i * 7) % STATUSES.length],
}));
export const countOf = (status: string) => int(ROWS.filter((r) => r.status === status).length);
