// Calendar-day arithmetic of U4 (BR14.1, BR14.3, NFR2.21). A local day `YYYY-MM-DD` becomes a
// day number (days since 1970-01-01) through Date.UTC, and back. No local hours are ever used,
// so a daylight-saving change can neither repeat nor skip a day.

const DAY_MS = 86_400_000;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Days shown by the grid: three weeks, Monday to Sunday (Q2). */
export const WEEKS_SHOWN = 3;
export const DAYS_PER_WEEK = 7;

/** `2026-11-27` -> its day number. Throws on text that is not a real calendar date. */
export function toDayNumber(day: string): number {
  const match = DATE_PATTERN.exec(day);
  if (!match) throw new RangeError(`Not a YYYY-MM-DD date: ${day}`);
  const [year, month, date] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const ms = Date.UTC(year, month - 1, date);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== date
  ) {
    throw new RangeError(`Not a calendar date: ${day}`);
  }
  return ms / DAY_MS;
}

/** Day number -> `YYYY-MM-DD`. */
export function fromDayNumber(dayNumber: number): string {
  return new Date(dayNumber * DAY_MS).toISOString().slice(0, 10);
}

/** The day `count` calendar days after `day` (before it when negative). */
export function addDays(day: string, count: number): string {
  return fromDayNumber(toDayNumber(day) + count);
}

/** Calendar days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return toDayNumber(to) - toDayNumber(from);
}

/** 0 for Monday ... 6 for Sunday. */
export function weekdayIndex(day: string): number {
  // 1970-01-01 (day 0) was a Thursday, index 3.
  return (((toDayNumber(day) + 3) % 7) + 7) % 7;
}

/** The Monday of the week of `day`. */
export function mondayOf(day: string): string {
  return addDays(day, -weekdayIndex(day));
}

/**
 * The 21 days of the grid (BR14.1): from the Monday two weeks before the current one up to the
 * Sunday of the current week, in order. Days after `today` are part of it (they are shown empty).
 */
export function gridDays(today: string): string[] {
  const first = toDayNumber(mondayOf(today)) - (WEEKS_SHOWN - 1) * DAYS_PER_WEEK;
  return Array.from({ length: WEEKS_SHOWN * DAYS_PER_WEEK }, (_, index) =>
    fromDayNumber(first + index),
  );
}

/** The UTC calendar day of an epoch instant, `YYYY-MM-DD` (the server's day, NFR1.23). */
export function utcDay(epochMs: number): string {
  return new Date(epochMs).toISOString().slice(0, 10);
}
