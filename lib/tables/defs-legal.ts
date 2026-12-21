import { Prisma } from "../generated/prisma/client.ts";
import type { SqlTableDef } from "./defs.ts";
import type { Tone } from "./shared.ts";

// Legal (MD, 21-Dec-26): the subjects and their action cards (lib/legal). Opened only by people given /legal
// (lib/access/pages.ts TABLE_PAGES "legal-"). Everything is changed in the row's side sheet, not in the table.
const TODAY = Prisma.raw(`(now() AT TIME ZONE 'Asia/Kolkata')::date`);
const LIVE = Prisma.raw(`NOT c.dropped AND c.status <> 'Done'`);
const NEEDS_MD = Prisma.raw(`(c.suggested OR c.status = 'Waiting for approval')`);
const PENDING = Prisma.raw(`(SELECT count(*) FROM legal_info i WHERE i.card_id = c.id AND NOT i.got)`);

const DATE_TONES: Record<string, Tone> = { "Date not known": "critical", "Date passed, result not entered": "critical", "Within 7 days": "warning", "Date fixed": "neutral", "No date": "neutral" };
const DUE_TONES: Record<string, Tone> = { Overdue: "critical", "Due today": "critical", "Within 7 days": "warning", Later: "neutral", "No deadline": "neutral", Closed: "good" };
const APPROVAL_TONES: Record<string, Tone> = { "Needs approval": "butter", Cleared: "neutral", Closed: "good" };
const STATUS_TONES: Record<string, Tone> = { "To do": "accent", "Waiting for info": "apricot", "Waiting for approval": "butter", Done: "good" };

export const LEGAL_TABLES = {
  "legal-subjects": {
    name: "legal-subjects",
    title: "Subjects",
    roles: [],
    source: () => Prisma.sql`(
      SELECT s.id::text AS id, s.name, s.court, s.protection, to_char(s.next_date, 'YYYY-MM-DD') AS "nextDate", s.next_for AS "nextFor", s.counsel, s.sort,
             CASE WHEN s.next_unknown THEN 'Date not known' WHEN s.next_date < ${TODAY} THEN 'Date passed, result not entered'
                  WHEN s.next_date <= ${TODAY} + 7 THEN 'Within 7 days' WHEN s.next_date IS NOT NULL THEN 'Date fixed' ELSE 'No date' END AS "dateState",
             count(c.id) FILTER (WHERE ${LIVE})::int AS "open",
             count(c.id) FILTER (WHERE ${LIVE} AND ${NEEDS_MD})::int AS "needsMd",
             count(c.id) FILTER (WHERE ${LIVE} AND c.due < ${TODAY})::int AS "overdue",
             (SELECT count(*) FROM legal_note n WHERE n.subject_id = s.id AND n.reply IS NULL)::int AS "unanswered"
      FROM legal_subject s LEFT JOIN legal_card c ON c.subject_id = s.id GROUP BY s.id) t`,
    columns: [
      { key: "name", label: "Subject", kind: "text", width: 220 },
      { key: "dateState", label: "Next date is", kind: "text", tones: DATE_TONES, width: 200 },
      { key: "nextDate", label: "Next date", kind: "day" },
      { key: "nextFor", label: "What is on that date", kind: "text", wrap: true },
      { key: "protection", label: "Protection in force", kind: "text", wrap: true },
      { key: "open", label: "Open cards", kind: "number", format: "int" },
      { key: "needsMd", label: "Need approval", kind: "number", format: "int" },
      { key: "overdue", label: "Overdue", kind: "number", format: "int" },
      { key: "court", label: "Court and case", kind: "text", wrap: true },
      { key: "counsel", label: "Counsel", kind: "text" },
      { key: "unanswered", label: "Suggestions waiting", kind: "number", format: "int" },
      { key: "sort", label: "Order", kind: "number", hidden: true },
      { key: "id", label: "Row", kind: "time", hidden: true },
    ],
    defaultOrder: Prisma.sql`"sort" ASC, "id"::bigint ASC`,
    defaultSort: null,
    tiebreak: Prisma.sql`"id" ASC`,
    defaultSize: 50,
    stats: [
      { label: "Subjects", sql: Prisma.sql`count(*)` },
      { label: "Open cards", sql: Prisma.sql`coalesce(sum("open"), 0)` },
      { label: "Need approval", sql: Prisma.sql`coalesce(sum("needsMd"), 0)` },
      { label: "Dates to chase", note: "not known, or passed", sql: Prisma.sql`count(*) FILTER (WHERE "dateState" IN ('Date not known', 'Date passed, result not entered'))`, filter: { key: "dateState", values: ["Date not known", "Date passed, result not entered"] } },
    ],
  },
  "legal-cards": {
    name: "legal-cards",
    title: "Action cards",
    roles: [],
    source: () => Prisma.sql`(
      SELECT c.id::text AS id, s.name AS subject, c.title, to_char(c.due, 'YYYY-MM-DD') AS due, c.status,
             c.status <> 'Done' AS "open",
             CASE WHEN c.status = 'Done' THEN 'Closed' WHEN c.due IS NULL THEN 'No deadline' WHEN c.due < ${TODAY} THEN 'Overdue' WHEN c.due = ${TODAY} THEN 'Due today'
                  WHEN c.due <= ${TODAY} + 7 THEN 'Within 7 days' ELSE 'Later' END AS "dueState",
             CASE WHEN c.status = 'Done' THEN 'Closed' WHEN ${NEEDS_MD} THEN 'Needs approval' ELSE 'Cleared' END AS approval,
             c.md_action AS "mdAction", c.manager_action AS "managerAction", c.latest,
             ${PENDING}::int AS "infoPending",
             (SELECT string_agg(DISTINCT i.from_whom, ', ') FROM legal_info i WHERE i.card_id = c.id AND NOT i.got) AS "infoFrom",
             (SELECT count(*) FROM legal_note n WHERE n.card_id = c.id AND n.reply IS NULL)::int AS "unanswered"
      FROM legal_card c JOIN legal_subject s ON s.id = c.subject_id WHERE NOT c.dropped) t`,
    columns: [
      { key: "title", label: "Action", kind: "text", wrap: true, width: 300 },
      { key: "subject", label: "Subject", kind: "text" },
      { key: "dueState", label: "Deadline is", kind: "text", tones: DUE_TONES },
      { key: "due", label: "Deadline", kind: "day" },
      { key: "approval", label: "MD approval", kind: "text", tones: APPROVAL_TONES },
      { key: "status", label: "Status", kind: "text", tones: STATUS_TONES },
      { key: "mdAction", label: "MD's action", kind: "text", wrap: true },
      { key: "managerAction", label: "Manager will", kind: "text", wrap: true },
      { key: "infoPending", label: "Info pending", kind: "number", format: "int" },
      { key: "infoFrom", label: "Info from", kind: "text" },
      { key: "latest", label: "Latest", kind: "text", wrap: true },
      { key: "unanswered", label: "Suggestions waiting", kind: "number", format: "int" },
      { key: "open", label: "Open", kind: "bool", words: ["Open", "Closed"] },
      { key: "id", label: "Row", kind: "time", hidden: true },
    ],
    // what is late first, then by deadline, cards without one last
    defaultOrder: Prisma.sql`"open" DESC, "due" ASC NULLS LAST`,
    defaultSort: null,
    tiebreak: Prisma.sql`"id" ASC`,
    defaultSize: 50,
    statsBeside: true,
    stats: [
      { label: "Cards", sql: Prisma.sql`count(*)` },
      { label: "Overdue", sql: Prisma.sql`count(*) FILTER (WHERE "dueState" = 'Overdue')`, filter: { key: "dueState", values: ["Overdue"] } },
      { label: "Need approval", sql: Prisma.sql`count(*) FILTER (WHERE approval = 'Needs approval')`, filter: { key: "approval", values: ["Needs approval"] } },
      { label: "Waiting for info", sql: Prisma.sql`count(*) FILTER (WHERE "open" AND ("infoPending" > 0 OR status = 'Waiting for info'))` },
    ],
  },
} satisfies Record<string, SqlTableDef>;
