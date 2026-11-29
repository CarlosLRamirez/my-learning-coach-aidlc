// Derived values of a goal, computed on every read (reliability-design.md, BR5.4, BR6.6).
import type { MacroGoal } from './entities';

/** A goal is ready to study with a definition of done, a deadline and at least one milestone. */
export function isReadyToStudy(
  goal: Pick<MacroGoal, 'doneDefinition' | 'deadline'>,
  milestoneCount: number,
): boolean {
  return Boolean(goal.doneDefinition) && Boolean(goal.deadline) && milestoneCount > 0;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function toUtcDay(localDate: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDate);
  if (!match) return null;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/**
 * BR5.4: local calendar days between the deadline and today (both `YYYY-MM-DD`). 0 when the
 * deadline is today or later, or when either date is missing or malformed.
 */
export function daysOverdue(deadline: string | null, today: string): number {
  if (!deadline) return 0;
  const end = toUtcDay(deadline);
  const now = toUtcDay(today);
  if (end === null || now === null) return 0;
  return Math.max(0, Math.round((now - end) / DAY_MS));
}
