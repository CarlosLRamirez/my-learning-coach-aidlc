// U4 calendar days (BR14.1-BR14.3, NFR2.21, Q2 A): weeks from Monday to Sunday, daylight-saving
// changes of March and November, future days, a session that crosses midnight and the end of the
// year. Each test fixes process.env.TZ to show that local hours never take part.
import { afterEach, describe, expect, it } from 'vitest';
import {
  addDays,
  gridDays,
  mondayOf,
  toDayNumber,
  weekdayIndex,
} from '../../../src/domain/progress/days';
import { computeDays } from '../../../src/domain/progress/grid';
import { buildSessionHistory, completedOf } from '../../fixtures';

const originalTz = process.env.TZ;
afterEach(() => {
  process.env.TZ = originalTz;
});

/** True when every day is exactly one calendar day after the previous one. */
const consecutive = (days: string[]) =>
  days.every((day, index) => index === 0 || toDayNumber(day) - toDayNumber(days[index - 1]!) === 1);

describe('calendar days of the grid (BR14.1, BR14.3)', () => {
  it('shows three weeks from Monday to Sunday ending on the Sunday of this week', () => {
    process.env.TZ = 'America/Mexico_City';
    const days = gridDays('2026-11-27'); // a Friday
    expect(days).toHaveLength(21);
    expect(days[0]).toBe('2026-11-09');
    expect(days[20]).toBe('2026-11-29');
    expect(weekdayIndex(days[0]!)).toBe(0);
    expect(weekdayIndex(days[20]!)).toBe(6);
    expect(consecutive(days)).toBe(true);
    expect(mondayOf('2026-11-23')).toBe('2026-11-23'); // a Monday is its own week start
    expect(mondayOf('2026-11-29')).toBe('2026-11-23'); // a Sunday belongs to the week before
  });

  it('the March daylight-saving change neither repeats nor skips a day (Europe/Madrid)', () => {
    process.env.TZ = 'Europe/Madrid';
    const days = gridDays('2026-04-01');
    expect(days).toContain('2026-03-29');
    expect(new Set(days).size).toBe(21);
    expect(consecutive(days)).toBe(true);
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30');
  });

  it('the November daylight-saving change neither repeats nor skips a day (America/New_York)', () => {
    process.env.TZ = 'America/New_York';
    const days = gridDays('2026-11-04');
    expect(days.filter((day) => day === '2026-11-01')).toHaveLength(1);
    expect(new Set(days).size).toBe(21);
    expect(consecutive(days)).toBe(true);
    expect(addDays('2026-11-01', 1)).toBe('2026-11-02');
  });

  it('crosses the end of the year', () => {
    process.env.TZ = 'Europe/Madrid';
    const days = gridDays('2027-01-01'); // a Friday
    expect(days[0]).toBe('2026-12-14');
    expect(days[20]).toBe('2027-01-03');
    expect(consecutive(days)).toBe(true);
  });

  it('rejects text that is not a real calendar date', () => {
    expect(() => toDayNumber('2026-02-31')).toThrow(RangeError);
    expect(() => toDayNumber('27/11/2026')).toThrow(RangeError);
  });
});

describe('computeDays (BR14.2)', () => {
  it('marks days after today as future and empty, even if a session claims one of them', () => {
    process.env.TZ = 'America/Mexico_City';
    const sessions = completedOf(
      buildSessionHistory([{ day: '2026-11-25' }, { day: '2026-11-28' }]),
    );
    const days = computeDays(sessions, '2026-11-27');
    const byDate = new Map(days.map((day) => [day.date, day]));
    expect(byDate.get('2026-11-27')).toEqual({
      date: '2026-11-27',
      studied: false,
      isToday: true,
      isFuture: false,
    });
    expect(byDate.get('2026-11-28')).toEqual({
      date: '2026-11-28',
      studied: false,
      isToday: false,
      isFuture: true,
    });
    expect(days.filter((day) => day.isFuture)).toHaveLength(2);
    expect(days.filter((day) => day.isToday)).toHaveLength(1);
  });

  it('a session started at 23:50 and closed at 00:10 counts for the day it was closed', () => {
    process.env.TZ = 'America/Mexico_City';
    const history = buildSessionHistory(
      [{ day: '2026-11-26', time: '00:10', minutes: 20 }],
      'America/Mexico_City',
    );
    // Started on the 25th at 23:50 local time (05:50 UTC on the 26th), closed on the 26th.
    expect(history[0]?.startedAt).toBe('2026-11-26T05:50:00.000Z');
    const days = computeDays(completedOf(history), '2026-11-27');
    expect(days.find((day) => day.date === '2026-11-26')?.studied).toBe(true);
    expect(days.find((day) => day.date === '2026-11-25')?.studied).toBe(false);
  });

  it('a day counts whether the goal was met or not; discarded sessions never count', () => {
    process.env.TZ = 'Europe/Madrid';
    const sessions = completedOf(
      buildSessionHistory(
        [
          { day: '2026-11-23', goalMet: false },
          { day: '2026-11-24', goalMet: true },
          { day: '2026-11-25', discarded: true },
        ],
        'Europe/Madrid',
      ),
    );
    const studied = computeDays(sessions, '2026-11-27')
      .filter((day) => day.studied)
      .map((day) => day.date);
    expect(studied).toEqual(['2026-11-23', '2026-11-24']);
  });
});
