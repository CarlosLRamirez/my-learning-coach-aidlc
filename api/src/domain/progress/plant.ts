// The plant of U4 (W20, BR13.1-BR13.5, Q1 A), a pure function of the completed sessions and the
// local day (NFR2.19): it reads no clock and stores nothing (ADR-002).
// Sessions are applied in close order (closedAt, then sessionId). Before each one, a whole local
// day without sessions since the previous one withers the plant (keeping its level); a session
// revives a withered plant; a session with the goal met grows it one level, up to 5. At the end
// the same whole-day check runs between the last session and today, which does not count yet.
import type {
  CompletedSession,
  PlantEvent,
  PlantLevelName,
  PlantState,
  PlantStateValue,
} from '../entities';
import { daysBetween } from './days';

export const MIN_LEVEL = 1;
export const MAX_LEVEL = 5;

export const LEVEL_NAMES: readonly PlantLevelName[] = [
  'semilla',
  'brote',
  'plantaPequena',
  'planta',
  'plantaEnFlor',
];

export function levelName(level: number): PlantLevelName {
  const index = Math.min(Math.max(level, MIN_LEVEL), MAX_LEVEL) - 1;
  return LEVEL_NAMES[index] ?? 'semilla';
}

/** Close order of BR13.2: by closedAt and, when two coincide, by sessionId. */
export function byCloseOrder(a: CompletedSession, b: CompletedSession): number {
  if (a.closedAt !== b.closedAt) return a.closedAt < b.closedAt ? -1 : 1;
  if (a.sessionId === b.sessionId) return 0;
  return a.sessionId < b.sessionId ? -1 : 1;
}

/** BR13.4: at least one whole local day without sessions lies between `from` and `to`. */
function missedAWholeDay(from: string, to: string): boolean {
  return daysBetween(from, to) >= 2;
}

export function computePlant(sessions: readonly CompletedSession[], today: string): PlantState {
  let level = MIN_LEVEL;
  let state: PlantStateValue = 'alive';
  let lastEvent: PlantEvent | undefined;
  /** The latest local day with a completed session seen so far. */
  let lastDay: string | undefined;

  for (const session of [...sessions].sort(byCloseOrder)) {
    const withered = lastDay !== undefined && missedAWholeDay(lastDay, session.closedLocalDay);
    if (withered) {
      // BR13.5: the session revives it; with the goal met it also grows (BR13.2).
      state = 'revived';
      lastEvent = 'revived';
      if (session.goalMet) level = Math.min(level + 1, MAX_LEVEL);
    } else {
      state = 'alive';
      if (session.goalMet) {
        lastEvent = level >= MAX_LEVEL ? 'maxed' : 'grew';
        level = Math.min(level + 1, MAX_LEVEL);
      } else {
        lastEvent = 'kept'; // BR13.3
      }
    }
    if (lastDay === undefined || session.closedLocalDay > lastDay) lastDay = session.closedLocalDay;
  }

  if (lastDay !== undefined && missedAWholeDay(lastDay, today)) state = 'withered';

  return {
    level,
    levelName: levelName(level),
    state,
    ...(lastEvent ? { lastEvent } : {}),
  };
}
