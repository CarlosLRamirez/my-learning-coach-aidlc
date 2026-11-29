// Test data builders typed with the domain types, so they break when the real shape changes.
import { randomUUID } from 'node:crypto';
import type {
  ActiveGoalAggregate,
  MacroGoal,
  Milestone,
  Source,
  StoredGoalAggregate,
  StudySession,
  WaitlistInterest,
} from '../src/domain/entities';
import { childId, ulid } from '../src/domain/ids';

export const FIXED_NOW = Date.parse('2026-11-27T15:00:00.000Z');
const FIXED_ISO = new Date(FIXED_NOW).toISOString();

function buildMilestones(goalId: string, titles: readonly string[], completed = 0): Milestone[] {
  return titles.map((title, position) => ({
    milestoneId: childId(goalId),
    goalId,
    title,
    position,
    completed: position < completed,
    ...(position < completed ? { completedAt: FIXED_ISO } : {}),
  }));
}

export function buildGoal(
  overrides: Partial<ActiveGoalAggregate['goal']> = {},
): ActiveGoalAggregate {
  const goalId = overrides.goalId ?? randomUUID();
  const titles = ['Lab de Services', 'Lab de Ingress', 'Lab de Storage', 'Simulacro de examen'];
  return {
    goal: {
      goalId,
      name: 'Certificación CKA',
      doneDefinition: 'Aprobar el examen CKA',
      deadline: '2027-03-31',
      status: 'active',
      createdAt: FIXED_ISO,
      ...overrides,
    },
    milestones: buildMilestones(goalId, titles),
    sources: [],
  };
}

/** Adds the counters the repository stores on the goal item. */
export function stored(aggregate: ActiveGoalAggregate): StoredGoalAggregate {
  return {
    ...aggregate,
    counters: {
      milestoneCount: aggregate.milestones.length,
      sourceCount: aggregate.sources.length,
    },
  };
}

/** A goal with `total` milestones of which the first `completed` are done. */
export function buildGoalWithProgress(
  total: number,
  completed: number,
  overrides: Partial<MacroGoal> = {},
): ActiveGoalAggregate {
  const base = buildGoal(overrides);
  const titles = Array.from({ length: total }, (_, index) => `Hito ${index + 1}`);
  return { ...base, milestones: buildMilestones(base.goal.goalId, titles, completed) };
}

export function buildWaitingGoal(overrides: Partial<MacroGoal> = {}): ActiveGoalAggregate {
  return buildGoalWithProgress(5, 2, {
    name: 'Curso de Rust',
    status: 'waiting',
    waitingSince: FIXED_ISO,
    ...overrides,
  });
}

export function buildFinishedGoal(overrides: Partial<MacroGoal> = {}): ActiveGoalAggregate {
  return buildGoalWithProgress(3, 3, {
    name: 'Certificación AWS',
    status: 'finished',
    finishedAt: FIXED_ISO,
    ...overrides,
  });
}

export function buildSource(goalId: string, name = 'Curso de KodeKloud'): Source {
  return { sourceId: childId(goalId), goalId, name, createdAt: FIXED_ISO };
}

export function buildInterest(title = 'Aprender Rust'): WaitlistInterest {
  return { interestId: ulid(), title, createdAt: FIXED_ISO };
}

/** A goal activated from an interest: only a name, so it is not ready to study (BR6.6). */
export function buildGoalFromInterest(title = 'Aprender Rust'): ActiveGoalAggregate {
  return {
    goal: {
      goalId: randomUUID(),
      name: title,
      doneDefinition: null,
      deadline: null,
      status: 'active',
      createdAt: FIXED_ISO,
    },
    milestones: [],
    sources: [],
  };
}

/**
 * Goal of the sessions built below. Since U2 a session starts only while its goal is the active
 * one (NFR2.10), so repository tests seed this goal with `seedSessionGoal`.
 */
export const SESSION_GOAL_ID = '0b9d6c1e-2f4a-4c8b-9a7e-5d3c2b1a0f9e';

export function buildActiveSession(overrides: Partial<StudySession> = {}): StudySession {
  return {
    sessionId: randomUUID(),
    goalId: SESSION_GOAL_ID,
    todayGoal: 'Terminar el lab de Ingress',
    sourceId: null,
    status: 'active',
    startedAt: FIXED_ISO,
    workSecondsAccumulated: 0,
    notes: '',
    completedMilestoneIds: [],
    // U3 defaults (BR9.1, NFR2.15): work, cycle 1 of 4, 25:00, running, revision 0.
    pomodoroPhase: 'work',
    pomodoroCycle: 1,
    phaseRemainingSeconds: 1500,
    paused: false,
    revision: 0,
    lastSaveKey: '',
    ...overrides,
  };
}

/** U3: tab ids are UUIDs (NFR1.19). */
export const TAB_A = '5f0c8a52-1d3b-4e7a-9c21-7b8e6d4f3a10';
export const TAB_B = 'a3e9b1c4-6f2d-4b8a-8e57-2c1d0f9e8b76';

/** U3: an active session owned by a tab, at a given revision (BR10.4). */
export function buildOwnedSession(
  ownerTabId = TAB_A,
  revision = 0,
  overrides: Partial<StudySession> = {},
): StudySession {
  return buildActiveSession({ ownerTabId, revision, ...overrides });
}

/** U3: an active session paused by the user in the middle of a work phase (BR9.4). */
export function buildPausedSession(overrides: Partial<StudySession> = {}): StudySession {
  return buildOwnedSession(TAB_A, 3, {
    paused: true,
    pauseReason: 'user',
    phaseRemainingSeconds: 1122,
    workSecondsAccumulated: 378,
    notes: 'Ingress con TLS',
    ...overrides,
  });
}

/** U3: a discarded session (BR12.2). */
export function buildDiscardedSession(overrides: Partial<StudySession> = {}): StudySession {
  return buildOwnedSession(TAB_A, 2, {
    status: 'discarded',
    discardedAt: new Date(FIXED_NOW + 10 * 60 * 1000).toISOString(),
    ...overrides,
  });
}

export function buildClosedSession(overrides: Partial<StudySession> = {}): StudySession {
  return buildActiveSession({
    status: 'completed',
    closedAt: new Date(FIXED_NOW + 50 * 60 * 1000).toISOString(),
    closedLocalDay: '2026-11-27',
    closingNote: 'Mañana sigo con el lab de Ingress',
    goalMet: true,
    workSecondsAccumulated: 3000,
    ...overrides,
  });
}

/** Stores the active goal that sessions from `buildActiveSession` belong to. */
export async function seedSessionGoal(goals: {
  createGoal(aggregate: ActiveGoalAggregate): Promise<void>;
}): Promise<ActiveGoalAggregate> {
  const aggregate = buildGoal({ goalId: SESSION_GOAL_ID });
  await goals.createGoal(aggregate);
  return aggregate;
}

// ---- U4: histories of sessions (unit-test-instructions.md, "Datos de prueba"). ----

export interface HistoryEntry {
  /** Local day of the close, `YYYY-MM-DD`. */
  day: string;
  goalMet?: boolean;
  /** A discarded session: it never counts (BR14.2). */
  discarded?: boolean;
  /** Local time of the close, `HH:MM` (20:00 by default). */
  time?: string;
  /** Minutes between the start and the close (50 by default). */
  minutes?: number;
  sessionId?: string;
}

/** Offset in ms of `timeZone` from UTC at the instant `epochMs` (positive east of UTC). */
function zoneOffsetMs(epochMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(epochMs));
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const asUtc = Date.UTC(
    value('year'),
    value('month') - 1,
    value('day'),
    value('hour'),
    value('minute'),
    value('second'),
  );
  return asUtc - Math.floor(epochMs / 1000) * 1000;
}

/** The UTC instant of a local wall time `day` + `time` in `timeZone`. */
export function localInstant(day: string, time: string, timeZone: string): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  const [hour, minute] = time.split(':').map(Number) as [number, number];
  const wall = Date.UTC(year, month - 1, date, hour, minute);
  let instant = wall - zoneOffsetMs(wall, timeZone);
  instant = wall - zoneOffsetMs(instant, timeZone);
  return new Date(instant).toISOString();
}

/**
 * Sessions closed on the given local days of `timeZone` (America/Mexico_City by default): each
 * entry is completed (with its goalMet) or discarded. Sessions start `minutes` (50) before closing.
 */
export function buildSessionHistory(
  entries: readonly HistoryEntry[],
  timeZone = 'America/Mexico_City',
): StudySession[] {
  return entries.map((entry, index) => {
    const closedAt = localInstant(entry.day, entry.time ?? '20:00', timeZone);
    const startedAt = new Date(
      Date.parse(closedAt) - (entry.minutes ?? 50) * 60 * 1000,
    ).toISOString();
    const sessionId = entry.sessionId ?? `s-${String(index + 1).padStart(4, '0')}`;
    if (entry.discarded) {
      return buildActiveSession({
        sessionId,
        startedAt,
        status: 'discarded',
        discardedAt: closedAt,
      });
    }
    return buildClosedSession({
      sessionId,
      startedAt,
      closedAt,
      closedLocalDay: entry.day,
      goalMet: entry.goalMet ?? true,
    });
  });
}

/** The C5 items of the completed sessions of a history (what Progress receives). */
export function completedOf(sessions: readonly StudySession[]) {
  return sessions
    .filter((session) => session.status === 'completed')
    .map((session) => ({
      sessionId: session.sessionId,
      closedLocalDay: session.closedLocalDay ?? '',
      goalMet: session.goalMet ?? false,
      closedAt: session.closedAt ?? '',
    }));
}

export function buildIdempotencyKey(): string {
  return randomUUID();
}
