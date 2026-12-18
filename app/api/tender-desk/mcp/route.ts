import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireApiKey } from "@/lib/tenderexec/dal";
import { logActivity } from "@/lib/tenderexec/activity-logger";

// The tender executive dashboard's MCP (its lib/mcp/tools/supply.ts and items.ts), for tender-agent's performance-certificate
// lookup (DASHBOARD_MCP_URL = <host>/api/tender-desk/mcp, header x-api-key = EXTERNAL_API_KEY). Read only, same tools and
// answers as there. Plain JSON-RPC over POST like our /api/mcp (lib/mcp/server.ts), no streaming: the Python client accepts JSON.
const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const MAX_LIMIT = 200;
const GLOSSARY = `Item names are upper-case catalog descriptions. Abbreviations:
- ARD / ARM = armoured, UNARD / UNARM = unarmoured; WIRE / STRIP = armour type
- AL / ALU = aluminium, CU = copper, CC/AL = copper-clad aluminium
- XLPE / PVC = insulation; FRLS = fire-retardant low-smoke; YY/FR = flexible PVC fire-retardant
- ABC = aerial bunched cable (LT unless the schedule says HT); HT = high tension, rated in KV (6, 11, 22, 33 KV)
- ACSR, AAAC, AAC, AACSR = bare overhead conductors, often named after animals (DOG, PANTHER, ZEBRA, MOOSE...), with a strand pattern like (6/4.72/7/1.57)
- SWG = standard wire gauge
Cable names look like "4 CORE X 50 SQ. MM. CU/ARD - WIRE (XLPE) - 11 KV".`;

type Args = Record<string, unknown>;
type ToolResult = { isError?: boolean; content: { type: "text"; text: string }[]; structuredContent?: unknown };
const ok = (result: unknown): ToolResult => ({ content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result });
const fail = (text: string): ToolResult => ({ isError: true, content: [{ type: "text", text }] });
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const limitOf = (v: unknown) => (Number.isInteger(v) && (v as number) >= 1 ? Math.min(v as number, MAX_LIMIT) : 50);

const TOOLS: Record<string, { description: string; inputSchema: object; run: (a: Args) => Promise<ToolResult> }> = {
  search_supply_history: {
    description: `Searches supply history (sale bills) of a cable and conductor manufacturer. Each row is one item on one sale bill, with party, party reference (PO / LOA no), utility, item code, item name, item schedule, quantity and amount.
At least one filter is required.
- partyRefNo: the party / purchase-order reference number, matched exactly (case-insensitive, surrounding spaces ignored).
- partyName: text that must appear in the party name (case-insensitive).
Returns total matches and up to limit rows. When total is larger than returned, narrow the filters.`,
    inputSchema: { type: "object", properties: { partyRefNo: { type: "string" }, partyName: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: MAX_LIMIT } } },
    async run(a) {
      const ref = str(a.partyRefNo), name = str(a.partyName);
      if (!ref && !name) return fail("Give at least one of partyRefNo or partyName.");
      const where = { ...(ref && { partyRefNo: { equals: ref, mode: "insensitive" as const } }), ...(name && { partyName: { contains: name, mode: "insensitive" as const } }) };
      const [total, rows] = await Promise.all([
        db.supplyHistory.count({ where }),
        db.supplyHistory.findMany({
          where,
          select: { saleBillNumber: true, saleBillDate: true, fy: true, partyName: true, partyRefNo: true, partyRefDate: true, utility: true, itemCode: true, itemName: true, itemSchedule: true, invoiceQty: true, rate: true, invoiceAmt: true },
          orderBy: [{ saleBillNumber: "asc" }, { itemCode: "asc" }],
          take: limitOf(a.limit),
        }),
      ]);
      return ok({ total, returned: rows.length, rows });
    },
  },
  list_item_categories: {
    description: `Lists every item schedule (category) in the product catalog of a cable and conductor manufacturer, with its item count, item code prefixes and one example item name.
Call this first. Then call search_items with schedule values copied exactly from this list.

${GLOSSARY}`,
    inputSchema: { type: "object", properties: {} },
    async run() {
      const rows = await db.items.findMany({ select: { itemcode: true, itemName: true, itemSchedule: true }, orderBy: { itemcode: "asc" } });
      const by = new Map<string, { schedule: string; count: number; codePrefixes: string[]; example: string }>();
      for (const r of rows) {
        const e = by.get(r.itemSchedule) ?? { schedule: r.itemSchedule, count: 0, codePrefixes: [], example: r.itemName };
        e.count++;
        const prefix = r.itemcode.slice(0, 4);
        if (!e.codePrefixes.includes(prefix)) e.codePrefixes.push(prefix);
        by.set(r.itemSchedule, e);
      }
      return ok({ categories: [...by.values()].sort((x, y) => y.count - x.count) });
    },
  },
  search_items: {
    description: `Searches the product catalog and returns item code, item name and item schedule.
Call list_item_categories first to learn the schedules and naming. At least one filter is required.
- schedules: exact schedule names from list_item_categories (any of them matches).
- keywords: every keyword must appear in the item name (case-insensitive). Use short tokens such as "XLPE", "CU", "4 CORE", "95 SQ", "11 KV", "DOG", not whole names: spacing in names varies ("SQ. MM.", "SQ.MM", "SQ MM").
- itemcodePrefix: start of the item code, for example "FA13".
Returns total matches and up to limit items. When total is larger than returned, narrow the filters.

${GLOSSARY}`,
    inputSchema: { type: "object", properties: { schedules: { type: "array", items: { type: "string" } }, keywords: { type: "array", items: { type: "string" } }, itemcodePrefix: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: MAX_LIMIT } } },
    async run(a) {
      const schedules = Array.isArray(a.schedules) ? a.schedules.filter((s): s is string => typeof s === "string") : [];
      const words = (Array.isArray(a.keywords) ? a.keywords : []).map(str).filter((w): w is string => !!w);
      const prefix = str(a.itemcodePrefix);
      if (!schedules.length && !words.length && !prefix) return fail("Give at least one of schedules, keywords or itemcodePrefix. Call list_item_categories to see what exists.");
      const where = {
        ...(schedules.length && { itemSchedule: { in: schedules } }),
        ...(prefix && { itemcode: { startsWith: prefix, mode: "insensitive" as const } }),
        AND: words.map((w) => ({ itemName: { contains: w, mode: "insensitive" as const } })),
      };
      const [total, items] = await Promise.all([
        db.items.count({ where }),
        db.items.findMany({ where, select: { itemcode: true, itemName: true, itemSchedule: true }, orderBy: { itemcode: "asc" }, take: limitOf(a.limit) }),
      ]);
      return ok({ total, returned: items.length, items });
    },
  },
};

type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: { name?: string; arguments?: Args; protocolVersion?: string } };

async function answer(m: Rpc) {
  const reply = (result: unknown) => ({ jsonrpc: "2.0", id: m.id ?? null, result });
  switch (m.method) {
    case "initialize": {
      const asked = m.params?.protocolVersion;
      return reply({ protocolVersion: asked && PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0], capabilities: { tools: {} }, serverInfo: { name: "tender-dashboard", version: "1.0.0" } });
    }
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: Object.entries(TOOLS).map(([name, t]) => ({ name, description: t.description, inputSchema: t.inputSchema, annotations: { readOnlyHint: true } })) });
    case "tools/call": {
      const tool = TOOLS[m.params?.name ?? ""];
      if (!tool) return { jsonrpc: "2.0", id: m.id ?? null, error: { code: -32602, message: `Unknown tool: ${m.params?.name}` } };
      const args = m.params?.arguments ?? {};
      await logActivity({ action: "MCP_CALL", tableName: "MCP", recordId: m.params?.name, referenceNo: "API key", details: `${m.params?.name} ${JSON.stringify(args)}`, userId: null, userName: "API key", userEmail: "" });
      return reply(await tool.run(args));
    }
    default:
      return { jsonrpc: "2.0", id: m.id ?? null, error: { code: -32601, message: `Method not found: ${m.method}` } };
  }
}

export async function POST(req: NextRequest) {
  const denied = await requireApiKey(req);
  if (denied) return denied;
  let msg: Rpc;
  try {
    msg = await req.json();
  } catch {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  // A notification (no id) gets no answer.
  if (msg.id === undefined || msg.id === null) return new Response(null, { status: 202 });
  return NextResponse.json(await answer(msg));
}

// No server-to-client stream: the spec lets a server answer GET with 405.
export function GET() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
