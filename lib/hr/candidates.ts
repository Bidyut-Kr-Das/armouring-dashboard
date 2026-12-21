// HR > Recruitment (user, 21-Dec-26): candidates for Laser from the "CANDIDATE PROFILES" sheet, read once by
// npm run import:hr-candidates (scripts/hr-candidate-import.ts); no sync. Pure: tests/hr/candidates.test.ts.
import { experienceMonths, normalizeCallStatus, normalizeSalary, normalizeStatus } from "./normalize.ts";

export const CANDIDATE_SHEET = "1LCZ6uT5e4FInUnTkX4FUor05uwgnTlVASyUW1Bzbnh0";
export const CANDIDATE_TAB = "MAIN SHEET";
/** The page holds Laser's candidates only: the tab's CATEGORY-B column. */
export const LASER = "LASER";

/** MAIN SHEET columns (0-based; header row 1). */
const C = {
  profile: 0, // A (no header)
  callStatus: 1, // B INTERVIEW CALL STATUS
  source: 2, // C Source
  company: 3, // D CATEGORY-B
  name: 7, // H Name (the CV's link is on this cell)
  resumeTitle: 8, // I
  contact: 9, // J Contact No.
  email: 10, // K Email/ LINKEDIN PROFILE LINK
  workExperience: 11, // L Work Exp
  annualSalary: 12, // M Annual Salary IN LAKHS
  currentEmployer: 17, // R
  currentDesignation: 18, // S Designation
  ug: 19, // T U.G. Course
  pg: 20, // U P. G. Course
  postPg: 21, // V Post P. G. Course
  currentPackage: 27, // AB CURRENT PACKAGE- IN LAKHS
  expectedPackage: 29, // AD EXPECTED PACKAGE
  scheduleDate: 35, // AJ SCHEDULE DATE
  interviewComment: 36, // AK COMMENTS OF INERVIEWER
  status: 38, // AM REJECTION REMARKS: the candidate's status (Not interested, Not suitable, Rejected, Pending call...)
} as const;

export type CandidateRow = {
  sheetRow: number;
  profile: string | null;
  callStatus: string | null;
  callRemark: string | null;
  source: string | null;
  company: string;
  name: string | null;
  attachments: string[];
  resumeTitle: string | null;
  contact: string | null;
  email: string | null;
  currentSalary: string | null;
  expectedSalary: string | null;
  workExperience: string | null;
  workExperienceMonths: number | null;
  currentEmployer: string | null;
  currentDesignation: string | null;
  highestEducation: string | null;
  scheduleDate: string | null; // YYYY-MM-DD
  interviewComment: string | null;
  status: string | null;
  sheetData: Record<string, string>;
};

const text = (v: unknown) => {
  const s = String(v ?? "").trim();
  return s === "" ? null : s;
};

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const ymd = (y: number, m: number, d: number) => {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : null;
};
const year = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));

/**
 * The sheet's schedule date as YYYY-MM-DD: "12/20/2021" (the sheet's month/day/year), "19-MAY-25", "26-FEBRUARY-24",
 * "24TH AUG, 2023", "27 SEP 2023". A date without a year ("13TH JUNE") or any other text gives null; the text stays in sheet_data.
 */
export function parseScheduleDate(v: unknown): string | null {
  const s = String(v ?? "").trim().toUpperCase();
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(s);
  if (m) return ymd(year(m[3]), Number(m[1]), Number(m[2]));
  m = /^(\d{1,2})(?:ST|ND|RD|TH)?[\s-]+([A-Z]{3,9})[\s,.-]+(\d{2}|\d{4})$/.exec(s);
  if (m) {
    const month = MONTHS.indexOf(m[2].slice(0, 3));
    return month < 0 ? null : ymd(year(m[3]), month + 1, Number(m[1]));
  }
  return null;
}

/** One MAIN SHEET row as a candidate, or null when it is not Laser's or holds no one (no name, contact or mail). */
export function candidateFromRow(row: unknown[], sheetRow: number, header: unknown[], link: string | null): CandidateRow | null {
  const at = (i: number) => text(row[i]);
  if (at(C.company)?.toUpperCase() !== LASER) return null;
  if (!at(C.name) && !at(C.contact) && !at(C.email)) return null;
  // The whole row as read, by header (an unnamed column by its letter), so nothing of the sheet is lost.
  const sheetData: Record<string, string> = {};
  row.forEach((v, i) => {
    const s = text(v);
    if (s) sheetData[text(header[i]) ?? columnLetter(i)] = s;
  });
  return {
    sheetRow,
    profile: at(C.profile),
    ...normalizeCallStatus(at(C.callStatus)),
    source: at(C.source),
    company: LASER,
    name: at(C.name),
    attachments: link ? [link] : [],
    resumeTitle: at(C.resumeTitle),
    contact: at(C.contact),
    email: at(C.email),
    currentSalary: normalizeSalary(at(C.currentPackage) ?? at(C.annualSalary)),
    expectedSalary: normalizeSalary(at(C.expectedPackage)),
    workExperience: at(C.workExperience),
    workExperienceMonths: experienceMonths(at(C.workExperience)),
    currentEmployer: at(C.currentEmployer),
    currentDesignation: at(C.currentDesignation),
    highestEducation: at(C.postPg) ?? at(C.pg) ?? at(C.ug),
    scheduleDate: parseScheduleDate(row[C.scheduleDate]),
    interviewComment: at(C.interviewComment),
    status: normalizeStatus(at(C.status)),
    sheetData,
  };
}

export function columnLetter(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** The last 10 digits of each number written in a contact cell ("9836116930\n 91 33 9836116930"): how a WhatsApp number finds its candidate. */
export function phoneKeys(v: string | null | undefined): string[] {
  return [...new Set((v ?? "").split(/[\n,;/]+/).map((p) => p.replace(/\D/g, "")).filter((d) => d.length >= 10).map((d) => d.slice(-10)))];
}
