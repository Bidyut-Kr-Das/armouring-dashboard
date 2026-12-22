// Costing sheet parsing (laser-tender app/api/costing/parsed + lib/costingMapping.mjs mapAutomationV2Result, user 21-Dec-26).
// Each docket's costing attachment (a Drive / AppSheet link in "SmartsheetTender"."attachmentUrl") is sent to the
// automation-v2 parsing queue (POST /api/jobs/costing-parse); the worker reads the sheet and calls back
// POST /api/costing/parsed (file.parsed_success / file.parsed_failed) with what it found, saved on the docket here.
// Pure, except updateByDocket: tests/tender/costing-parsed.test.ts.
import { createHmac, timingSafeEqual } from "node:crypto";
import { extractNumericDocket } from "./sync/costing.ts";

/** The docket fields the parsed sheet fills ("SmartsheetTender"). */
export type ParsedCosting = Partial<{
  priceBasis: string;
  proposedErpItemName: string;
  proposedQty: string;
  cvaValue: string;
  aluminiumPrice: number;
  aluminiumAlloyPrice: number;
  copperTapePrice: number;
  extrudedSemiconductivePrice: number;
  htXlpePrice: number;
  pvcTypeSt2Price: number;
  galvanisedSteelFlatStripPrice: number;
  fillerPrice: number;
}>;
type MaterialField = "aluminiumPrice" | "aluminiumAlloyPrice" | "copperTapePrice" | "extrudedSemiconductivePrice" | "htXlpePrice" | "pvcTypeSt2Price" | "galvanisedSteelFlatStripPrice" | "fillerPrice";

// laser-tender lib/costingMapping.mjs MATERIAL_PATTERNS: a raw material's name -> its price column; first match wins.
const MATERIALS: { field: MaterialField; re: RegExp }[] = [
  { field: "aluminiumAlloyPrice", re: /^alumi[mn]i?um\s+alloy/i },
  { field: "aluminiumAlloyPrice", re: /^al\.?\s*alloy/i },
  { field: "aluminiumPrice", re: /^alumi[mn]i?um$/i },
  { field: "aluminiumPrice", re: /^al\b|^al\.?$/i },
  { field: "copperTapePrice", re: /^copper/i },
  { field: "extrudedSemiconductivePrice", re: /^extruded\s+semiconductive/i },
  { field: "extrudedSemiconductivePrice", re: /^semicon/i },
  { field: "htXlpePrice", re: /^(ht|lt|tr)[\s-]?xlpe/i },
  { field: "htXlpePrice", re: /^xlpe/i },
  { field: "pvcTypeSt2Price", re: /pvc.*st[\s-]?2/i },
  { field: "pvcTypeSt2Price", re: /(^|\s)st[\s-]?2/i },
  { field: "galvanisedSteelFlatStripPrice", re: /^galvanis/i },
  { field: "fillerPrice", re: /^filler/i },
];

export function materialField(name: string): MaterialField | null {
  const n = String(name ?? "").trim();
  if (!n || /round\s+wire/i.test(n)) return null; // no column for round wire
  return MATERIALS.find((m) => m.re.test(n))?.field ?? null;
}

const str = (v: unknown) => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
};
const num = (v: unknown) => {
  if (v === null || v === undefined || v === "") return null;
  const n = parseFloat(String(v));
  return Number.isNaN(n) ? null : n;
};

/**
 * The worker's COSTING_ATTACHMENT_PARSING `result` as docket fields (laser-tender mapAutomationV2Result): price -> priceBasis;
 * tables[].materials -> the material prices; tables[].rows[] item_name / quantity / cva -> proposedErpItemName / proposedQty /
 * cvaValue, one line each. Only values found are given, so a stored value is never cleared.
 */
export function mapParsedCosting(result: unknown): ParsedCosting {
  if (!result || typeof result !== "object") return {};
  const r = result as { price?: unknown; tables?: unknown };
  const out: ParsedCosting = {};
  const price = str(r.price);
  if (price) out.priceBasis = price;
  const names: string[] = [], qtys: string[] = [], cvas: string[] = [];
  for (const table of Array.isArray(r.tables) ? r.tables : []) {
    if (!table || typeof table !== "object") continue;
    const t = table as { materials?: unknown; rows?: unknown };
    if (t.materials && typeof t.materials === "object" && !Array.isArray(t.materials))
      for (const [name, value] of Object.entries(t.materials)) {
        const field = materialField(name);
        const n = num(value);
        if (field && n !== null) out[field] = n;
      }
    for (const row of Array.isArray(t.rows) ? t.rows : []) {
      if (!row || typeof row !== "object") continue;
      const w = row as Record<string, unknown>;
      const name = str(w.item_name ?? w.itemName);
      if (name) names.push(name);
      const qty = str(w.quantity);
      if (qty) qtys.push(qty);
      const cva = str(w.cva);
      if (cva) cvas.push(cva);
    }
  }
  if (names.length) out.proposedErpItemName = names.join("\n");
  if (qtys.length) out.proposedQty = qtys.join("\n");
  if (cvas.length) out.cvaValue = cvas.join("\n");
  return out;
}

/** `sha256=HMAC_SHA256(secret, "{timestamp}.{rawBody}")` as the worker signs (x-webhook-timestamp / x-webhook-signature). */
export function validSignature(secret: string, timestamp: string | null, signature: string | null, rawBody: string): boolean {
  if (!secret || !timestamp || !/^\d+$/.test(timestamp) || !signature) return false;
  const want = Buffer.from(`sha256=${createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex")}`);
  const got = Buffer.from(signature);
  return got.length === want.length && timingSafeEqual(got, want);
}

/**
 * Who may call back: the worker that carries our client id (AUTOMATION_V2_CLIENT_ID, the one each queued job names, in the
 * X-Webhook-Client-Id header or the body), or a valid signature when AUTOMATION_V2_WEBHOOK_SECRET is set. Neither set: no one.
 * (laser-tender let every call in while its secret was empty; it was.)
 */
export function callerAllowed(env: { clientId?: string; secret?: string }, headers: Headers, body: { client_id?: unknown; data?: { client_id?: unknown } }, rawBody: string): boolean {
  const clientId = env.clientId?.trim();
  const given = headers.get("x-webhook-client-id") ?? headers.get("x-client-id") ?? body.client_id ?? body.data?.client_id;
  if (clientId && typeof given === "string" && given.length === clientId.length && timingSafeEqual(Buffer.from(given), Buffer.from(clientId))) return true;
  const secret = env.secret?.trim().replace(/^"|"$/g, "");
  return !!secret && validSignature(secret, headers.get("x-webhook-timestamp"), headers.get("x-webhook-signature"), rawBody);
}

/** Has the docket parsed costing already (laser-tender hasParsedCosting): a CVA value or a proposed quantity. */
export const hasParsedCosting = (t: { cvaValue: string | null; proposedQty: string | null }) =>
  [t.cvaValue, t.proposedQty].some((v) => !!v?.trim() && v.trim() !== "-");

/** The tokens a docket no. is looked up by when it is not found exactly: the full no. and its number, 5 digits only (laser-tender updateByDocket). */
export const docketTokens = (docket: string) => [...new Set([docket, extractNumericDocket(docket)].filter((t): t is string => !!t && /^\d{5}$/.test(t)))];
