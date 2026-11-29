// Single-table key schema (scalability-design.md, infrastructure-specification.md).
// One user, so the partition key is fixed; the sort key depends on the item type.

export const USER_PK = 'USER';

export const ACTIVE_GOAL_SK = 'ACTIVE_GOAL';
export const ACTIVE_SESSION_SK = 'ACTIVE_SESSION';
export const LAST_CLOSED_SK = 'LAST_CLOSED';
export const SESSION_PREFIX = 'SESSION#';

/** U2 (scalability-design.md): waitlist interests, their counter and the goal status index. */
export const WAITLIST_PREFIX = 'WAITLIST#';
export const WAITLIST_COUNT_SK = 'WAITLIST_COUNT';
export const GOAL_STATUS_PREFIX = 'GOALSTATUS#';

/**
 * U4 (plan, points 1 and 2): one `CLOSED#<closedLocalDay>#<closedAt>#<sessionId>` record per
 * completed session, written inside the close transaction, and the one-off backfill marker.
 */
export const CLOSED_PREFIX = 'CLOSED#';
export const PROGRESS_BACKFILLED_SK = 'PROGRESS_BACKFILLED';
/** Sorts after any `#…` suffix: `CLOSED#<day>~` is the upper bound of the records of `<day>`. */
export const CLOSED_DAY_UPPER_SUFFIX = '~';

/** Value of the `type` attribute that tells items apart in the table. */
export const ItemType = {
  Goal: 'GOAL',
  Milestone: 'MILESTONE',
  Source: 'SOURCE',
  Session: 'SESSION',
  ActiveGoal: 'ACTIVE_GOAL',
  ActiveSession: 'ACTIVE_SESSION',
  LastClosed: 'LAST_CLOSED',
  Idempotency: 'IDEMPOTENCY',
  WaitlistInterest: 'WAITLIST_INTEREST',
  WaitlistCount: 'WAITLIST_COUNT',
  GoalStatusIndex: 'GOAL_STATUS',
  ClosedSession: 'CLOSED_SESSION',
  ProgressBackfilled: 'PROGRESS_BACKFILLED',
} as const;

/** Statuses that have an index item; the active goal is read through ACTIVE_GOAL instead. */
export type IndexedGoalStatus = 'waiting' | 'finished';

export type ItemTypeValue = (typeof ItemType)[keyof typeof ItemType];

export interface ItemKey {
  PK: string;
  SK: string;
}

export function goalSk(goalId: string): string {
  return `GOAL#${goalId}`;
}

export function milestoneSk(goalId: string, milestoneId: string): string {
  return `GOAL#${goalId}#MS#${milestoneId}`;
}

export function sourceSk(goalId: string, sourceId: string): string {
  return `GOAL#${goalId}#SRC#${sourceId}`;
}

/** Sessions sort by start instant; `startedAt` is an ISO-8601 UTC instant. */
export function sessionSk(startedAt: string, sessionId: string): string {
  return `${SESSION_PREFIX}${startedAt}#${sessionId}`;
}

/** U4: the record of a completed session, sorted by local day, then close instant, then id. */
export function closedSk(closedLocalDay: string, closedAt: string, sessionId: string): string {
  return `${CLOSED_PREFIX}${closedLocalDay}#${closedAt}#${sessionId}`;
}

/** U4: the lowest sort key of the records closed on `day` or later. */
export function closedFromSk(day: string): string {
  return `${CLOSED_PREFIX}${day}`;
}

/** U4: a sort key above every record closed on `day` or earlier. */
export function closedToSk(day: string): string {
  return `${CLOSED_PREFIX}${day}${CLOSED_DAY_UPPER_SUFFIX}`;
}

export function waitlistSk(interestId: string): string {
  return `${WAITLIST_PREFIX}${interestId}`;
}

/** Prefix of the index items of one status: `GOALSTATUS#waiting#`. */
export function goalStatusPrefix(status: IndexedGoalStatus): string {
  return `${GOAL_STATUS_PREFIX}${status}#`;
}

export function goalStatusSk(status: IndexedGoalStatus, goalId: string): string {
  return `${goalStatusPrefix(status)}${goalId}`;
}

export function idempotencySk(key: string): string {
  return `IDEMP#${key}`;
}

export function key(sk: string): ItemKey {
  return { PK: USER_PK, SK: sk };
}
