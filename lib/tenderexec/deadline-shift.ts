/**
 * The write for a new deadline date. `deadline` always holds the latest date
 * and `previousDeadline` the one it replaced. Returns null when nothing should
 * change: no new date, or one that is not later than the current deadline.
 */
export function deadlineShift(
  deadline: Date | null,
  next: Date | null | undefined,
): { deadline: Date; previousDeadline?: Date } | null {
  if (!next) return null;
  if (!deadline) return { deadline: next };
  if (next.getTime() <= deadline.getTime()) return null;
  return { deadline: next, previousDeadline: deadline };
}
