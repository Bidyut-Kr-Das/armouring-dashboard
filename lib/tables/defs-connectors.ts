import { Prisma } from "../generated/prisma/client.ts";
import { CONNECTORS, CONNECTORS_OFF } from "../connectors.ts";
import type { SqlTableDef } from "./defs.ts";

const sqlDef = (d: SqlTableDef) => d;
const rows = Prisma.join(CONNECTORS.map((c) => Prisma.sql`(${c.key}, ${c.label}, ${c.path}, ${c.what})`));

// The Connectors page's Sync jobs tab (lib/connectors.ts): every scheduled sync with its On / Off switch.
export const CONNECTOR_TABLES = {
  "sync-jobs": sqlDef({
    name: "sync-jobs",
    title: "Sync jobs",
    source: () => Prisma.sql`(
      SELECT x.key AS id, x.label AS connector, CASE WHEN coalesce(s.value, '[]'::jsonb) @> to_jsonb(x.key::text) THEN 'Off' ELSE 'On' END AS state,
             x.what, x.path
      FROM (VALUES ${rows}) x(key, label, path, what)
      LEFT JOIN settings s ON s.key = ${CONNECTORS_OFF}) t`,
    columns: [
      { key: "connector", label: "Connector", kind: "text" },
      { key: "state", label: "On / Off", kind: "text", edit: ["On", "Off"], tones: { On: "good", Off: "critical" } },
      { key: "what", label: "What it syncs", kind: "text" },
      { key: "path", label: "Route", kind: "text", copy: true },
    ],
    defaultOrder: Prisma.sql`id ASC`,
    defaultSort: null,
    tiebreak: Prisma.sql`id ASC`,
    defaultSize: 50,
  }),
};
