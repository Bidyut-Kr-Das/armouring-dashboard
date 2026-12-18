// Contract GTP (Puja, 18-Dec-26; lib/tender/contract-gtp.ts): one row per contract of the ERP's SC REPORT with its GTP, and the list of a
// contract GTP's benefit changes (scope key = its gtp_docket id), each accepted or rejected on app/contract/gtp-changes.
import { Prisma } from "../generated/prisma/client.ts";
import type { ColumnDef, SqlTableDef } from "./defs.ts";
import { textDay } from "./text-values.ts";
import { GTP_RUN_STALE_MINUTES } from "./defs-gtp.ts";
import { CONTRACT_RECORDS_KEY, LINKED_DOCKET } from "../tender/contract-gtp-keys.ts";

const text = (key: string, label: string, o: Partial<ColumnDef> = {}): ColumnDef => ({ key, label, kind: "text", ...o });
const int = (key: string, label: string): ColumnDef => ({ key, label, kind: "number", format: "int" });
const hidden = (key: string): ColumnDef => ({ key, label: key, kind: "text", hidden: true });

const DECISIONS = (id: string) => `coalesce((SELECT value::jsonb FROM app_setting WHERE key = 'contract_gtp_decisions:' || ${id}), '{}'::jsonb)`;
const PROPOSALS = (result: string) => `CASE WHEN jsonb_typeof(${result}->'proposals') = 'array' THEN ${result}->'proposals' ELSE '[]'::jsonb END`;

export const CONTRACT_GTP_TABLES = {
  "tq-contract-gtp": {
    name: "tq-contract-gtp",
    title: "Contract GTP",
    columns: [
      text("contractNo", "Contract no", { copy: true }),
      { key: "contractDate", label: "Contract date", kind: "day" },
      text("party", "Party"),
      text("partyOrderNo", "Party order no"),
      text("quotationNo", "Quotation no"),
      text("docket", "Enquiry docket", { copy: true }),
      text("itemNames", "Items"),
      int("items", "Item codes"),
      text("gtp", "GTP", { tones: { Generated: "good", Generating: "warning", Failed: "critical", "Not made": "neutral" } }),
      int("waiting", "Changes waiting"),
      int("accepted", "Changes accepted"),
      int("rejected", "Changes rejected"),
      hidden("gtpRecord"),
      hidden("gtpMessage"),
    ],
    source: () => Prisma.sql`(
      WITH sc AS (
        SELECT btrim(data->>'Contract Number') AS c, nullif(btrim(data->>'Quotation Number'), '') AS q, nullif(btrim(data->>'Customer Name'), '') AS party,
               nullif(btrim(data->>'Party Order No'), '') AS po, btrim(data->>'Contract Date') AS cd, nullif(btrim(data->>'Item Code'), '') AS code, nullif(btrim(data->>'Item Name'), '') AS item
          FROM sheet_snapshot WHERE sheet_key = 'SC_MC_IC' AND tab_name = 'SC REPORT' AND nullif(btrim(data->>'Contract Number'), '') IS NOT NULL),
      g AS (SELECT c, max(q) AS q, max(party) AS party, max(po) AS po, min(cd) AS cd, count(DISTINCT code)::int AS items, string_agg(DISTINCT item, '; ') AS names FROM sc GROUP BY c),
      rec AS (SELECT k AS c, v AS id FROM jsonb_each_text(coalesce((SELECT value::jsonb FROM app_setting WHERE key = ${CONTRACT_RECORDS_KEY}), '{}'::jsonb)) x(k, v))
      SELECT g.c AS "contractNo", ${textDay("cd")} AS "contractDate", g.party, g.po AS "partyOrderNo", g.q AS "quotationNo", ${Prisma.raw(LINKED_DOCKET("g.c", "g.q"))} AS "docket",
             g.names AS "itemNames", g.items, rec.id AS "gtpRecord",
             CASE WHEN r.status IS NULL THEN 'Not made' WHEN r.status = 'running' AND NOT r.stale THEN 'Generating' WHEN r.status = 'done' THEN 'Generated' ELSE 'Failed' END AS "gtp",
             CASE WHEN r.stale THEN 'The run stopped before it finished. Generate again.' ELSE r.message END AS "gtpMessage",
             p.waiting, p.accepted, p.rejected
        FROM g LEFT JOIN rec ON upper(rec.c) = upper(g.c)
        LEFT JOIN LATERAL (SELECT x.status, x.message, x.status = 'running' AND x."createdAt" < (now() AT TIME ZONE 'UTC') - make_interval(mins => ${GTP_RUN_STALE_MINUTES}) AS stale
                             FROM gtp_auto_run x WHERE x."recordId" = rec.id ORDER BY x."createdAt" DESC LIMIT 1) r ON true
        LEFT JOIN LATERAL (SELECT count(*) FILTER (WHERE d.value IS NULL)::int AS waiting, count(*) FILTER (WHERE d.value->>'choice' = 'accept')::int AS accepted,
                                  count(*) FILTER (WHERE d.value->>'choice' = 'reject')::int AS rejected
                             FROM (SELECT y."result" FROM gtp_auto_run y WHERE y."recordId" = rec.id AND y.status = 'done' ORDER BY y."createdAt" DESC LIMIT 1) l
                             CROSS JOIN LATERAL jsonb_array_elements(${Prisma.raw(PROPOSALS('l."result"'))}) pr
                             LEFT JOIN LATERAL (SELECT ${Prisma.raw(DECISIONS("rec.id"))} -> (pr->>'id') AS value) d ON true) p ON rec.id IS NOT NULL
    ) t`,
    defaultOrder: Prisma.sql`"contractDate" DESC NULLS LAST`,
    tiebreak: Prisma.sql`"contractNo" ASC`,
    defaultSort: { key: "contractDate", dir: "desc" },
    defaultSize: 25,
    roles: [],
  } satisfies SqlTableDef,

  "tq-contract-gtp-changes": {
    name: "tq-contract-gtp-changes",
    title: "Contract GTP changes",
    columns: [
      text("decision", "Decision", { tones: { Waiting: "warning", Accepted: "good", Rejected: "neutral" } }),
      text("item", "Item"),
      text("sl", "Sl. No."),
      text("particulars", "Particulars"),
      text("fromValue", "GTP value"),
      text("toValue", "Proposed value"),
      text("unit", "Unit"),
      text("kind", "Kind of benefit"),
      text("benefit", "Benefit"),
      text("clause", "Clause"),
      text("quote", "Clause text"),
      text("decidedBy", "Decided by"),
      hidden("id"),
      { key: "n", label: "n", kind: "number", format: "int", hidden: true },
    ],
    source: ({ key }) => Prisma.sql`(
      SELECT pr.ord::int AS "n", pr.p->>'id' AS "id", coalesce(pr.p->>'item', '') || ' (' || coalesce(pr.p->>'erpCode', '') || ')' AS "item", pr.p->>'sl' AS "sl",
             pr.p->>'particulars' AS "particulars", pr.p->>'from' AS "fromValue", pr.p->>'to' AS "toValue", pr.p->>'unit' AS "unit", pr.p->>'kind' AS "kind", pr.p->>'benefit' AS "benefit",
             concat_ws(', ', nullif(pr.p->>'clause', ''), (pr.p->>'file') || ' p.' || (pr.p->>'page')) AS "clause", pr.p->>'quote' AS "quote",
             CASE d.v->>'choice' WHEN 'accept' THEN 'Accepted' WHEN 'reject' THEN 'Rejected' ELSE 'Waiting' END AS "decision",
             CASE WHEN d.v IS NULL THEN NULL ELSE (d.v->>'by') || ', ' || to_char((d.v->>'at')::timestamptz AT TIME ZONE 'Asia/Kolkata', 'DD Mon HH24:MI') END AS "decidedBy"
        FROM (SELECT y."result" FROM gtp_auto_run y WHERE y."recordId" = ${key ?? ""} AND y.status = 'done' ORDER BY y."createdAt" DESC LIMIT 1) l
        CROSS JOIN LATERAL jsonb_array_elements(${Prisma.raw(PROPOSALS('l."result"'))}) WITH ORDINALITY AS pr(p, ord)
        LEFT JOIN LATERAL (SELECT coalesce((SELECT value::jsonb FROM app_setting WHERE key = 'contract_gtp_decisions:' || ${key ?? ""}), '{}'::jsonb) -> (pr.p->>'id') AS v) d ON true
    ) t`,
    defaultOrder: Prisma.sql`"n" ASC`,
    tiebreak: Prisma.sql`"n" ASC`,
    defaultSort: null,
    defaultSize: 50,
    roles: [],
  } satisfies SqlTableDef,
};
