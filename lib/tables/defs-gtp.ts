import { Prisma } from "../generated/prisma/client.ts";
import type { ColumnDef, SqlTableDef } from "./defs.ts";

// The GTP page's table (app/gtp; laser-gtp-generation components/data-table/data-table-container.tsx COLUMNS), 14-Dec-26.
// Same columns, order and filter words as the old app. Registered in TABLES (defs.ts); signed-in readers only (roles: []).
// The hidden columns carry what the row's buttons need (app/gtp/_table.tsx): file lists as JSON text, the latest AUTO GTP
// run and the latest review step. Column names inside the SQL are the source's (migration 20261214180000_gtp).

const text = (key: string, label: string, o: Partial<ColumnDef> = {}): ColumnDef => ({ key, label, kind: "text", search: true, ...o });
const word = (key: string, label: string, o: Partial<ColumnDef> = {}): ColumnDef => ({ key, label, kind: "text", ...o });
const hidden = (key: string): ColumnDef => ({ key, label: key, kind: "text", hidden: true });

/** A run still "running" after this long stopped with its server (laser-gtp-generation app/api/auto-gtp/route.ts STALE_MS). */
export const GTP_RUN_STALE_MINUTES = 10;

export const GTP_TABLES = {
  "gtp-dockets": {
    name: "gtp-dockets",
    title: "Dockets",
    columns: [
      text("docketNumber", "Docket Number", { copy: true }),
      text("utility", "Utility"),
      text("partyName", "Party Name", { copy: true }),
      text("projectRefNo", "Project Ref No"),
      text("enquiryTenderNo", "Enquiry/Tender No"),
      text("loiNo", "Reference No/LOI No/PO No", { editText: true }),
      text("project", "Project", { editText: true }),
      word("excelFiles", "Excel Files"),
      word("autoGtp", "AUTO GTP", { tones: { "Draft ready": "good", Running: "warning", Failed: "critical" } }),
      word("realGtps", "Real GTP"),
      word("compare", "Compare"),
      word("orientation", "Orientation"),
      word("titleBlock", "Title Block"),
      word("generate", "Generate GTP"),
      word("review", "Review", { tones: { "In review": "warning", Approved: "good", "Sent to client": "good" } }),
      hidden("id"), hidden("files"), hidden("realFiles"), hidden("titleRows"),
      hidden("autoStep"), hidden("autoMessage"), hidden("autoCounts"), { key: "hasDraft", label: "hasDraft", kind: "bool", hidden: true },
      { key: "version", label: "version", kind: "number", format: "int", hidden: true },
      hidden("reviewStage"), { key: "reviewVersion", label: "reviewVersion", kind: "number", format: "int", hidden: true }, hidden("reviewSentTo"), hidden("reviewAt"),
    ],
    // "createdAt" is a timestamp without zone holding UTC (written by Prisma), so "now" is taken in UTC too.
    source: () => Prisma.sql`(
      SELECT d."id" AS "id", d."docketNumber" AS "docketNumber", d."utility" AS "utility", d."partyName" AS "partyName", d."projectRefNo" AS "projectRefNo",
        d."enquiryTenderNo" AS "enquiryTenderNo", d."loiNo" AS "loiNo", d."Project" AS "project",
        CASE WHEN f.files IS NULL THEN 'No files' ELSE 'Has files' END AS "excelFiles", f.files::text AS "files",
        CASE r.status WHEN 'running' THEN 'Running' WHEN 'done' THEN 'Draft ready' WHEN 'failed' THEN 'Failed' ELSE 'Not run' END AS "autoGtp",
        r.step AS "autoStep", r.message AS "autoMessage", r.counts::text AS "autoCounts",
        EXISTS (SELECT 1 FROM gtp_auto_run x WHERE x."recordId" = d."id" AND x.status = 'done') AS "hasDraft",
        CASE WHEN g.files IS NULL THEN 'No GTP' ELSE 'Has GTP' END AS "realGtps", g.files::text AS "realFiles",
        CASE WHEN g.files IS NULL THEN 'No Real GTP' WHEN EXISTS (SELECT 1 FROM gtp_auto_run x WHERE x."recordId" = d."id" AND x.status = 'done') THEN 'Can compare' ELSE 'No draft' END AS "compare",
        'Portrait' AS "orientation",
        CASE d."titleBlockMode" WHEN 'custom' THEN 'Custom' WHEN 'none' THEN 'None' ELSE 'Standard' END AS "titleBlock", d."titleBlockCustomRows"::text AS "titleRows",
        CASE WHEN coalesce(d."generationVersion", 0) > 0 THEN 'Generated' ELSE 'Not generated' END AS "generate", coalesce(d."generationVersion", 0) AS "version",
        CASE m.stage WHEN 'review' THEN 'In review' WHEN 'approved' THEN 'Approved' WHEN 'client' THEN 'Sent to client' ELSE 'Not sent' END AS "review",
        m.stage AS "reviewStage", m.version AS "reviewVersion", m."sentTo" AS "reviewSentTo", to_char(m."createdAt", 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "reviewAt"
      FROM gtp_docket d
      LEFT JOIN LATERAL (SELECT json_agg(json_build_object('id', a."id", 'name', a."name") ORDER BY a."createdAt", a."id") AS files FROM gtp_attachment a WHERE a."recordId" = d."id") f ON true
      LEFT JOIN LATERAL (SELECT json_agg(json_build_object('id', s."id", 'name', s."name") ORDER BY s."name") AS files FROM gtp_smartsheet_file s WHERE s."docketNumber" = d."docketNumber") g ON true
      LEFT JOIN LATERAL (
        SELECT CASE WHEN x.status = 'running' AND x."createdAt" < (now() AT TIME ZONE 'UTC') - make_interval(mins => ${GTP_RUN_STALE_MINUTES}) THEN 'failed' ELSE x.status END AS status,
          x.step, CASE WHEN x.status = 'running' AND x."createdAt" < (now() AT TIME ZONE 'UTC') - make_interval(mins => ${GTP_RUN_STALE_MINUTES}) THEN 'The run stopped before it finished. Start it again.' ELSE x.message END AS message, x.counts
        FROM gtp_auto_run x WHERE x."recordId" = d."id" ORDER BY x."createdAt" DESC LIMIT 1) r ON true
      LEFT JOIN LATERAL (SELECT y.stage, y.version, y."sentTo", y."createdAt" FROM gtp_mail y WHERE y."recordId" = d."id" ORDER BY y."createdAt" DESC LIMIT 1) m ON true
    ) t`,
    defaultOrder: Prisma.sql`"docketNumber" ASC NULLS LAST`,
    tiebreak: Prisma.sql`"id" ASC`,
    defaultSort: { key: "docketNumber", dir: "asc" },
    defaultSize: 25,
    roles: [],
  } satisfies SqlTableDef,
  // The AUTO GTP pane of the preview window (app/gtp/_preview.tsx): the values of the docket's newest finished draft, one
  // row per value, in the draft's order. `scope.key` is the docket's id. The same run the Draft download is built from
  // (lib/gtp/generate-for-record.ts) and the same Source / Tender Requirement text (lib/gtp/auto/draft.ts).
  "gtp-auto-values": {
    name: "gtp-auto-values",
    title: "AUTO GTP draft",
    columns: [
      text("item", "Item"),
      word("sl", "Sl. No."),
      text("particulars", "Particulars"),
      word("unit", "Unit"),
      text("value", "Guaranteed Value"),
      text("source", "Source"),
      text("tender", "Tender Requirement"),
      word("status", "Status", { tones: { OK: "good", FLAGGED: "warning", MISSING: "critical" } }),
      text("flag", "Reason"),
      { key: "n", label: "n", kind: "number", format: "int", hidden: true },
    ],
    source: ({ key }) => Prisma.sql`(
      SELECT (i.ord * 100000 + v.ord)::int AS "n", coalesce(i.item->>'title', '') AS "item", coalesce(v.val->>'sl', '') AS "sl",
        coalesce(v.val->>'particulars', '') AS "particulars", coalesce(v.val->>'unit', '') AS "unit", coalesce(v.val->>'value', '') AS "value",
        CASE WHEN coalesce(v.val->>'sourceType', '') = '' THEN '' ELSE (v.val->>'sourceType') || ': ' || coalesce(v.val->>'sourceRef', '') END AS "source",
        CASE WHEN coalesce(v.val->>'tenderValue', '') = '' THEN '' ELSE (v.val->>'tenderValue') || coalesce(' (' || (v.val->>'tenderRef') || ')', '') END AS "tender",
        coalesce(v.val->>'status', '') AS "status", coalesce(v.val->>'flag', '') AS "flag"
      FROM (SELECT x."result" FROM gtp_auto_run x WHERE x."recordId" = ${key ?? ""} AND x.status = 'done' ORDER BY x."createdAt" DESC LIMIT 1) r
      CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(r."result"->'items') = 'array' THEN r."result"->'items' ELSE '[]'::jsonb END) WITH ORDINALITY AS i(item, ord)
      CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(i.item->'values') = 'array' THEN i.item->'values' ELSE '[]'::jsonb END) WITH ORDINALITY AS v(val, ord)
    ) t`,
    defaultOrder: Prisma.sql`"n" ASC`,
    tiebreak: Prisma.sql`"n" ASC`,
    defaultSort: null,
    defaultSize: 100,
    roles: [],
  } satisfies SqlTableDef,
  // The Compare window (app/gtp/_compare.tsx): the rows of the docket's newest stored comparison of its Real GTP file with
  // its AUTO GTP draft (lib/gtp/compare.ts, written by lib/gtp/desk.ts runCompare), in the Real GTP's order. Only the
  // mismatches: matching rows are left out and counted in the window's summary (user, 15-Dec-26). `scope.key` is the
  // docket's id. Nothing else reads gtp_compare (migration 20261214210000_gtp_compare).
  "gtp-compare-rows": {
    name: "gtp-compare-rows",
    title: "Values that differ",
    columns: [
      text("product", "Item"),
      text("particulars", "Particulars"),
      word("unit", "Unit"),
      text("real", "Real GTP value"),
      text("auto", "AUTO GTP value"),
      word("result", "Difference", { tones: { Different: "critical", "Blank in AUTO": "warning", "Blank in Real": "neutral", "Only in Real": "warning", "Only in AUTO": "accent" } }),
      text("reason", "Why"),
      { key: "n", label: "n", kind: "number", format: "int", hidden: true },
    ],
    // The Real GTP value is the offered one when the file has it, else the required one.
    source: ({ key }) => Prisma.sql`(
      SELECT v.ord::int AS "n", coalesce(v.val->>'product', '') AS "product", coalesce(v.val->>'particulars', '') AS "particulars", coalesce(v.val->>'unit', '') AS "unit",
        coalesce(nullif(trim(v.val->>'offered'), ''), v.val->>'required', '') AS "real", coalesce(v.val->>'auto', '') AS "auto",
        coalesce(v.val->>'result', '') AS "result", coalesce(v.val->>'reason', '') AS "reason"
      FROM (SELECT c."rows" FROM gtp_compare c WHERE c."recordId" = ${key ?? ""} ORDER BY c."createdAt" DESC, c."id" DESC LIMIT 1) r
      CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(r."rows") = 'array' THEN r."rows" ELSE '[]'::jsonb END) WITH ORDINALITY AS v(val, ord)
      WHERE coalesce(v.val->>'result', '') <> 'Match'
    ) t`,
    defaultOrder: Prisma.sql`"n" ASC`,
    tiebreak: Prisma.sql`"n" ASC`,
    defaultSort: null,
    defaultSize: 100,
    roles: [],
  } satisfies SqlTableDef,
};
