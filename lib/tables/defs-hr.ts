import { Prisma } from "../generated/prisma/client.ts";
import { CALL_STATUSES, HR_STATUSES } from "../hr/normalize.ts";
import type { Tone } from "./shared.ts";
import type { SqlTableDef } from "./defs.ts";
import { fileLine } from "./defs-tx-tenders.ts";

// HR > Recruitment (user, 21-Dec-26): Laser's candidates (hr_candidate, lib/hr/candidates.ts) and their conversations
// (hr_candidate_thread). Every column but Company (always Laser) is edited on the page (app/hr/recruitment/actions.ts); call
// status and status are dropdowns of lib/hr/normalize.ts, the others' choices the values in use (app/hr/recruitment/page.tsx).
// Files are in the row's side sheet (the last column), not a column of their own.

// Every call status and status has its own soft colour (user, 21-Dec-26): good news green and mint, a step ahead blue,
// waiting butter / apricot, a no rose / red. Status is still the word itself (house rule), never colour alone.
export const HR_CALL_TONES: Record<(typeof CALL_STATUSES)[number], Tone> = {
  INTERESTED: "good",
  "WALK IN": "mint",
  ONLINE: "accent",
  "NOT CONFIRMED YET": "butter",
  "COMPANY PROFILE TO BE SENT": "butter",
  "JD TO BE SENT": "butter",
  "COULD NOT CONNECT": "apricot",
  "WRONG NUMBER": "apricot",
  "NOT INTERESTED": "rose",
  "DIFFERENT PRODUCT LINE": "rose",
  "CANT RELOCATE": "rose",
  DISTANCE: "rose",
  "NOT SUITABLE": "critical",
  OTHER: "neutral",
};
export const HR_STATUS_TONES: Record<(typeof HR_STATUSES)[number], Tone> = {
  "PENDING CALL": "butter",
  "INTERESTED, NOT SCHEDULED": "mint",
  SCHEDULED: "accent",
  INTERVIEWED: "accent",
  "ON HOLD": "butter",
  STANDBY: "butter",
  SELECTED: "good",
  JOINED: "good",
  "NOT ANSWERING": "apricot",
  "NO SHOW": "rose",
  "NOT INTERESTED": "rose",
  "NOT SUITABLE": "critical",
  REJECTED: "critical",
};

/**
 * An attachment's label: the file name an upload keeps after "#" (app/api/hr/candidates/[id]/files), a Naukri profile,
 * a Drive file by its place in the list, else the link's last part.
 */
const LABEL = `CASE WHEN position('#' in a.url) > 0 THEN split_part(a.url, '#', 2)
  WHEN a.url ~* 'naukri\\.com' THEN 'Naukri CV' WHEN a.url ~* 'drive\\.google\\.com' THEN 'Drive file ' || a.n
  ELSE regexp_replace(regexp_replace(a.url, '[?#].*$', ''), '^.*/', '') END`;
const FILES = `(SELECT string_agg(${fileLine(LABEL, "split_part(a.url, '#', 1)", "a.url")}, E'\\n' ORDER BY a.n) FROM unnest(c.attachments) WITH ORDINALITY a(url, n))`;

export const HR_TABLES = {
  "hr-candidates": {
    name: "hr-candidates",
    title: "Candidates",
    roles: [],
    source: () => Prisma.sql`(
      SELECT c.id::text AS id, c.profile, c.call_status AS "callStatus", c.call_remark AS "callRemark", c.source, c.company, c.name,
             ${Prisma.raw(FILES)} AS attachments, cardinality(c.attachments) AS files,
             c.resume_title AS "resumeTitle", c.contact, c.email, c.current_salary AS "currentSalary", c.expected_salary AS "expectedSalary",
             round(c.work_experience_months / 12.0, 1)::float8 AS "workExperience", c.work_experience_months AS "workExperienceMonths",
             c.work_experience AS "workExperienceText", to_char(c.experience_from, 'YYYY-MM-DD') AS "experienceFrom",
             to_char(c.experience_to, 'YYYY-MM-DD') AS "experienceTo", c.current_employer AS "currentEmployer", c.current_designation AS "currentDesignation",
             c.highest_education AS "highestEducation", to_char(c.schedule_date, 'YYYY-MM-DD') AS "scheduleDate",
             c.interview_comment AS "interviewComment", c.status,
             (SELECT count(*) FROM hr_candidate_thread t WHERE t.candidate_id = c.id)::int AS messages,
             (SELECT to_char(max(t.sent_at) AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') FROM hr_candidate_thread t WHERE t.candidate_id = c.id) AS "lastMessage"
      FROM hr_candidate c) t`,
    columns: [
      { key: "profile", label: "Profile", kind: "text" },
      { key: "callStatus", label: "Call status", kind: "text", tones: HR_CALL_TONES },
      { key: "callRemark", label: "Call remark", kind: "text", editText: "multiline", wrap: true },
      { key: "source", label: "Source", kind: "text" },
      { key: "company", label: "Company", kind: "text" },
      { key: "name", label: "Name", kind: "text", editText: true },
      { key: "attachments", label: "Attachments", kind: "text", format: "files", hidden: true },
      { key: "files", label: "Files", kind: "number", hidden: true },
      { key: "resumeTitle", label: "Resume title", kind: "text", editText: "multiline", wrap: true },
      { key: "contact", label: "Contact", kind: "text", editText: true, format: "phone" },
      { key: "email", label: "Mail", kind: "text", editText: true },
      { key: "currentSalary", label: "Current salary (lakhs)", kind: "text", editText: true },
      { key: "expectedSalary", label: "Expected salary (lakhs)", kind: "text", editText: true },
      // years (filter Min / Max in years); the cell shows "7 y 6 m" and edits years and months (app/hr/recruitment/_table.tsx)
      { key: "workExperience", label: "Work experience (years)", kind: "number", width: 190 },
      { key: "workExperienceMonths", label: "Work experience months", kind: "number", hidden: true },
      { key: "workExperienceText", label: "Work experience as written", kind: "text", hidden: true },
      { key: "experienceFrom", label: "Experience from", kind: "day", editText: true },
      { key: "experienceTo", label: "Experience to", kind: "day", editText: true },
      { key: "currentEmployer", label: "Current employer", kind: "text", editText: true },
      { key: "currentDesignation", label: "Current designation", kind: "text", editText: true },
      { key: "highestEducation", label: "Highest education", kind: "text", editText: true },
      { key: "scheduleDate", label: "Schedule date", kind: "day", editText: true },
      { key: "interviewComment", label: "Comment of interview", kind: "text", editText: "multiline", wrap: true },
      { key: "status", label: "Status", kind: "text", tones: HR_STATUS_TONES },
      { key: "messages", label: "Messages", kind: "number", format: "int", hidden: true }, // counted on the row's button
      { key: "lastMessage", label: "Last message", kind: "day", hidden: true },
      { key: "id", label: "Row", kind: "time", hidden: true },
    ],
    defaultOrder: Prisma.sql`"id"::bigint DESC`,
    defaultSort: null,
    tiebreak: Prisma.sql`"id" DESC`,
    defaultSize: 50,
    stats: [
      { label: "Candidates", sql: Prisma.sql`count(*)` },
      { label: "Interviews ahead", sql: Prisma.sql`count(*) FILTER (WHERE "scheduleDate" >= to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD'))`, note: "schedule date from today" },
      { label: "Selected", sql: Prisma.sql`count(*) FILTER (WHERE status IN ('SELECTED', 'JOINED'))`, filter: { key: "status", values: ["SELECTED", "JOINED"] } },
      { label: "With messages", sql: Prisma.sql`count(*) FILTER (WHERE messages > 0)` },
    ],
  },
} satisfies Record<string, SqlTableDef>;
