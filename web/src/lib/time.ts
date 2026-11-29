// Time helpers of the session flow.

/** BR3.4: elapsed time measured with performance.now, which ignores changes of the system clock. */
export function createElapsedClock(
  baseSeconds: number,
  now: () => number = () => performance.now(),
) {
  const startedAt = now();
  return {
    seconds(): number {
      return baseSeconds + Math.max(0, Math.floor((now() - startedAt) / 1000));
    },
  };
}

export type ElapsedClock = ReturnType<typeof createElapsedClock>;

/** BR3.9: the local calendar day of the user's computer, `YYYY-MM-DD`. */
export function localDay(date: Date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** BR5.4: local calendar days since the deadline (`YYYY-MM-DD`); 0 on that day or before. */
export function daysOverdue(deadline: string | null, today: string = localDay()): number {
  const parse = (value: string) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    return match ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
  };
  const end = deadline ? parse(deadline) : null;
  const now = parse(today);
  if (end === null || now === null) return 0;
  return Math.max(0, Math.round((now - end) / DAY_MS));
}

/** An ISO instant as the local calendar date `dd/mm/aaaa` of the user's computer. */
export function formatInstantDate(instant: string): string {
  const date = new Date(instant);
  return Number.isNaN(date.getTime()) ? '' : formatDate(localDay(date));
}

/** "50 min" (rounded to the nearest minute). */
export function formatMinutes(seconds: number): string {
  return `${Math.round(seconds / 60)} min`;
}

/** `2027-03-31` -> `31/03/2027`, without time-zone conversions. */
export function formatDate(isoDate: string | null): string {
  if (!isoDate) return 'Sin fecha';
  const [year, month, day] = isoDate.split('-');
  return `${day}/${month}/${year}`;
}
