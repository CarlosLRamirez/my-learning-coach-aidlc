// U4 plant (BR13.1-BR13.5, the table of functional-spec.md, NFR7.4): one test per row of the
// table plus the edges of the plan (revived back to alive, level 5 cap, discarded sessions and
// the sessionId tie-break). computePlant is pure, so the time zone never changes its result.
import { afterEach, describe, expect, it } from 'vitest';
import type { CompletedSession } from '../../../src/domain/entities';
import { computePlant, levelName } from '../../../src/domain/progress/plant';
import { buildSessionHistory, completedOf, type HistoryEntry } from '../../fixtures';

const originalTz = process.env.TZ;
afterEach(() => {
  process.env.TZ = originalTz;
});

const history = (entries: HistoryEntry[]): CompletedSession[] =>
  completedOf(buildSessionHistory(entries));

/** `count` sessions with the goal met on consecutive days starting at `first` (day of Nov 2026). */
function grownTo(count: number, first = 1): HistoryEntry[] {
  return Array.from({ length: count }, (_, index) => ({
    day: `2026-11-${String(first + index).padStart(2, '0')}`,
    goalMet: true,
  }));
}

describe('computePlant (BR13)', () => {
  it('starts alive at level 1, semilla, with no event (BR13.1)', () => {
    expect(computePlant([], '2026-11-27')).toEqual({
      level: 1,
      levelName: 'semilla',
      state: 'alive',
    });
  });

  it('alive at level N < 5 with the goal met grows to N + 1: "Creció" (BR13.2)', () => {
    const plant = computePlant(history(grownTo(2, 25)), '2026-11-26');
    expect(plant).toEqual({
      level: 3,
      levelName: 'plantaPequena',
      state: 'alive',
      lastEvent: 'grew',
    });
  });

  it('alive at level 5 with the goal met stays at 5: "Ya está en flor"', () => {
    const plant = computePlant(history(grownTo(5, 20)), '2026-11-24');
    expect(plant).toMatchObject({ level: 5, levelName: 'plantaEnFlor', lastEvent: 'maxed' });
  });

  it('alive at level N without the goal met keeps N and stays alive: "Hoy no creció" (BR13.3)', () => {
    const plant = computePlant(
      history([
        { day: '2026-11-26', goalMet: true },
        { day: '2026-11-27', goalMet: false },
      ]),
      '2026-11-27',
    );
    expect(plant).toEqual({ level: 2, levelName: 'brote', state: 'alive', lastEvent: 'kept' });
  });

  it('withered at level N with the goal met revives at min(N + 1, 5): "Revivió" (BR13.5)', () => {
    const plant = computePlant(
      history([...grownTo(2, 20), { day: '2026-11-25', goalMet: true }]),
      '2026-11-25',
    );
    expect(plant).toEqual({
      level: 4,
      levelName: 'planta',
      state: 'revived',
      lastEvent: 'revived',
    });
  });

  it('withered at level 5 with the goal met revives and stays at 5', () => {
    const plant = computePlant(history([...grownTo(5, 1), { day: '2026-11-10' }]), '2026-11-10');
    expect(plant).toMatchObject({ level: 5, state: 'revived', lastEvent: 'revived' });
  });

  it('withered at level N without the goal met revives at N: "Revivió" (BR13.5)', () => {
    const plant = computePlant(
      history([...grownTo(1, 20), { day: '2026-11-23', goalMet: false }]),
      '2026-11-23',
    );
    expect(plant).toEqual({ level: 2, levelName: 'brote', state: 'revived', lastEvent: 'revived' });
  });

  it('a whole local day without sessions up to today withers it without losing levels (BR13.4, Q1 A)', () => {
    const sessions = history(grownTo(3, 20));
    // Last session on the 22nd; the 23rd passed without sessions; today is the 24th.
    expect(computePlant(sessions, '2026-11-24')).toMatchObject({ level: 4, state: 'withered' });
    // Yesterday's session keeps it alive: today does not count until it ends.
    expect(computePlant(sessions, '2026-11-23')).toMatchObject({ level: 4, state: 'alive' });
  });

  it('"revived" only describes the last session: the next one without withering is alive again', () => {
    const plant = computePlant(
      history([
        { day: '2026-11-20', goalMet: true },
        { day: '2026-11-25', goalMet: false },
        { day: '2026-11-26', goalMet: false },
      ]),
      '2026-11-26',
    );
    expect(plant).toEqual({ level: 2, levelName: 'brote', state: 'alive', lastEvent: 'kept' });
  });

  it('never goes above level 5, whatever the number of sessions', () => {
    const plant = computePlant(history(grownTo(12, 1)), '2026-11-12');
    expect(plant.level).toBe(5);
    expect(levelName(9)).toBe('plantaEnFlor');
    expect(levelName(0)).toBe('semilla');
  });

  it('discarded sessions do not count: they neither grow the plant nor keep it alive (BR14.2)', () => {
    process.env.TZ = 'America/Mexico_City';
    const sessions = history([
      { day: '2026-11-20', goalMet: true },
      { day: '2026-11-21', discarded: true },
      { day: '2026-11-22', discarded: true },
    ]);
    expect(sessions).toHaveLength(1);
    expect(computePlant(sessions, '2026-11-22')).toMatchObject({ level: 2, state: 'withered' });
  });

  it('orders by closedAt and breaks ties by sessionId, whatever the input order', () => {
    process.env.TZ = 'Europe/Madrid';
    const sameInstant = '2026-11-27T20:00:00.000Z';
    const sessions: CompletedSession[] = [
      { sessionId: 'b', closedLocalDay: '2026-11-27', goalMet: false, closedAt: sameInstant },
      { sessionId: 'a', closedLocalDay: '2026-11-27', goalMet: true, closedAt: sameInstant },
    ];
    const forwards = computePlant(sessions, '2026-11-27');
    const backwards = computePlant([...sessions].reverse(), '2026-11-27');
    // 'a' grows it to 2 first, then 'b' (the later one) keeps it: lastEvent comes from 'b'.
    expect(forwards).toEqual({ level: 2, levelName: 'brote', state: 'alive', lastEvent: 'kept' });
    expect(backwards).toEqual(forwards);
  });
});
