"use server";

import { auth } from "@/auth";
import { canRead, canWrite } from "@/lib/access/pages";
import { changed } from "@/lib/cached";
import { db } from "@/lib/db";
import { normalizeSalary } from "@/lib/hr/normalize";

const HR = "/hr";

/** Table column -> hr_candidate field, for the plain text columns (blank clears). */
const TEXT = {
  profile: "profile", callStatus: "callStatus", callRemark: "callRemark", source: "source", name: "name", resumeTitle: "resumeTitle", contact: "contact", email: "email",
  currentEmployer: "currentEmployer",
  currentDesignation: "currentDesignation", highestEducation: "highestEducation", interviewComment: "interviewComment", status: "status",
} as const;

const DATES = { scheduleDate: "scheduleDate", experienceFrom: "experienceFrom", experienceTo: "experienceTo" } as const;

/**
 * One cell of HR > Recruitment (user, 21-Dec-26): every column but Company (always Laser) is edited by whoever may change /hr.
 * Dates YYYY-MM-DD; salaries in lakhs a year, stored as normalizeSalary writes them; work experience as months (0 to 720).
 * Returns an error or null.
 */
export async function saveCandidate(id: string, column: string, value: string): Promise<string | null> {
  if (!canWrite((await auth())?.user, HR)) return "You may not change candidates.";
  if (!/^\d+$/.test(id)) return "Unknown candidate.";
  const v = value.trim();
  if (v.length > 20_000) return "That is too long.";
  let data: Record<string, unknown>;
  if (column in TEXT) data = { [TEXT[column as keyof typeof TEXT]]: v || null };
  else if (column in DATES) {
    if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return "Write the date as YYYY-MM-DD.";
    const at = v ? new Date(`${v}T00:00:00Z`) : null;
    if (at && (Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== v)) return "That is not a date.";
    data = { [DATES[column as keyof typeof DATES]]: at };
  } else if (column === "currentSalary" || column === "expectedSalary") {
    data = { [column]: normalizeSalary(v) };
  } else if (column === "workExperience") {
    const months = v === "" ? null : Number(v);
    if (months !== null && (!Number.isInteger(months) || months < 0 || months > 720)) return "Work experience is 0 to 60 years.";
    data = { workExperienceMonths: months };
  } else return "This column cannot be changed.";
  const { count } = await db.hrCandidate.updateMany({ where: { id: BigInt(id) }, data });
  if (!count) return "This candidate is no longer there.";
  changed();
  return null;
}

export type ThreadMessage = { id: string; channel: string; direction: string; body: string; sentAt: string; from: string | null };

/** A candidate's conversation, oldest first (the newest 500). */
export async function candidateThread(id: string): Promise<ThreadMessage[] | { error: string }> {
  if (!canRead((await auth())?.user, HR)) return { error: "You may not open candidates." };
  if (!/^\d+$/.test(id)) return { error: "Unknown candidate." };
  const rows = await db.hrCandidateThread.findMany({ where: { candidateId: BigInt(id) }, orderBy: { sentAt: "desc" }, take: 500 });
  return rows.reverse().map((r) => ({ id: String(r.id), channel: r.channel, direction: r.direction, body: r.body, sentAt: r.sentAt.toISOString(), from: r.phone ?? r.email }));
}
