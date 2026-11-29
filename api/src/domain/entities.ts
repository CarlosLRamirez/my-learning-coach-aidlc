// Domain types from functional-design/entities.md (U1, extended by U2) with the shapes of
// contracts C2/C3.

export type GoalStatus = 'active' | 'waiting' | 'finished';
export type SessionStatus = 'active' | 'completed' | 'discarded';
/** U3 (BR9.2): phases of the Pomodoro. */
export type PomodoroPhase = 'work' | 'break' | 'longBreak';
/** U3 (entities.md): why a session is paused: the user, "¿Sigues ahí?" (BR9.6) or a resume (BR11.2). */
export type PauseReason = 'user' | 'idleCheck' | 'resume';

/** Text limits from entities.md (characters). */
export const LIMITS = {
  goalName: 120,
  doneDefinition: 500,
  milestoneTitle: 120,
  sourceName: 120,
  interestTitle: 120,
  todayGoal: 200,
  notes: 20000,
  closingNote: 1000,
} as const;

/** NFR3.5: list caps per goal and for the waitlist. */
export const CAPS = {
  milestonesPerGoal: 40,
  sourcesPerGoal: 40,
  waitlistInterests: 200,
} as const;

export interface MacroGoal {
  goalId: string;
  name: string;
  /** Null only for a goal activated from a waitlist interest until it is completed (BR6.6). */
  doneDefinition: string | null;
  /** Local calendar date `YYYY-MM-DD`; null like doneDefinition. */
  deadline: string | null;
  status: GoalStatus;
  createdAt: string;
  /** When the goal moved to the waitlist; orders the "En espera" list (BR6.3). */
  waitingSince?: string;
  finishedAt?: string;
}

/**
 * Counters stored on the `GOAL#<goalId>` item (scalability-design.md, NFR3.5). Every add or
 * remove changes them in the same transaction; marking, unmarking and closing do not.
 */
export interface GoalCounters {
  milestoneCount: number;
  sourceCount: number;
}

export interface Milestone {
  milestoneId: string;
  goalId: string;
  title: string;
  position: number;
  completed: boolean;
  completedAt?: string;
}

export interface Source {
  sourceId: string;
  goalId: string;
  name: string;
  /** Absent only on sources written before U2 (none exist: the skeleton was never deployed). */
  createdAt?: string;
}

/** Loose interest of the waitlist: only a title (entities.md, U2). */
export interface WaitlistInterest {
  interestId: string;
  title: string;
  createdAt: string;
}

export interface StudySession {
  sessionId: string;
  goalId: string;
  todayGoal: string;
  sourceId: string | null;
  status: SessionStatus;
  startedAt: string;
  closedAt?: string;
  /** Local calendar day of the user's computer when the session was closed (BR3.9). */
  closedLocalDay?: string;
  /** Since U3 (BR9.5): only seconds of the work phase without pause. Never decreases. */
  workSecondsAccumulated: number;
  notes: string;
  closingNote?: string;
  goalMet?: boolean;
  completedMilestoneIds: string[];
  /** Client timestamp of the last autosave; informative only, it decides nothing (U3). */
  clientUpdatedAt?: string;
  // ---- U3 (entities.md, reliability-design.md). A session stored before U3 lacks them and is
  // read with the defaults of `normalizeSession` (NFR9.5). ----
  pomodoroPhase: PomodoroPhase;
  /** 1 to 4. */
  pomodoroCycle: number;
  phaseRemainingSeconds: number;
  paused: boolean;
  pauseReason?: PauseReason;
  /** The tab that writes the session (BR10.4); absent until a tab owns it. */
  ownerTabId?: string;
  /** Goes up by one on every accepted save (BR10.4). */
  revision: number;
  /** Idempotency-Key of the last applied autosave (NFR2.16); empty when none. Never returned. */
  lastSaveKey?: string;
  discardedAt?: string;
}

/** Response shape `Session` of C3: the stored session plus the source name resolved by the server. */
export type SessionView = Omit<StudySession, 'lastSaveKey'> & {
  /** BR11.5: the source's name, or "Fuente eliminada"; absent when the session has no source. */
  sourceName?: string;
};

/** Aggregate read by goal id: the goal with its milestones and sources. */
export interface ActiveGoalAggregate {
  goal: MacroGoal;
  milestones: Milestone[];
  sources: Source[];
}

/** Aggregate plus the counters stored on the goal item (U2 writes need them). */
export interface StoredGoalAggregate extends ActiveGoalAggregate {
  counters: GoalCounters;
}

export interface Progress {
  completed: number;
  total: number;
  percent: number;
}

/** Response shape `Goal` of contract C2 (U2: doneDefinition nullable, finishedAt added). */
export interface GoalView {
  goalId: string;
  name: string;
  doneDefinition: string | null;
  deadline: string | null;
  status: GoalStatus;
  milestones: { milestoneId: string; title: string; completed: boolean }[];
  sources: { sourceId: string; name: string }[];
  progress: Progress;
  readyToStudy: boolean;
  finishedAt?: string;
}

/** Item of `GET /api/goals?status=waiting` (copy written when the goal moved to waiting). */
export interface WaitingGoalSummary {
  goalId: string;
  name: string;
  waitingSince: string;
  progress: Progress;
}

/** Item of `GET /api/goals?status=finished`. */
export interface FinishedGoalSummary {
  goalId: string;
  name: string;
  finishedAt: string;
}

/** Item of `GET /api/waitlist`: one list with interests and paused goals (Q2, BR6.3). */
export type WaitlistEntry =
  | { kind: 'interest'; interestId: string; title: string; createdAt: string }
  | {
      kind: 'goal';
      goalId: string;
      name: string;
      waitingSince: string;
      progress: Progress;
    };

// ---- U4 (entities.md): computed from the completed sessions, never stored (ADR-002). ----

/** Item of `SessionsInternal.listCompletedSessions` (C5; U4 adds `closedAt`). */
export interface CompletedSession {
  sessionId: string;
  /** Local day of the user's computer when it was closed, `YYYY-MM-DD`. */
  closedLocalDay: string;
  goalMet: boolean;
  /** ISO-8601 UTC instant of the close. */
  closedAt: string;
}

export type PlantLevelName = 'semilla' | 'brote' | 'plantaPequena' | 'planta' | 'plantaEnFlor';
export type PlantStateValue = 'alive' | 'withered' | 'revived';
/** What the last completed session did to the plant, for the message of P5 (BR13.6). */
export type PlantEvent = 'grew' | 'kept' | 'revived' | 'maxed';

export interface PlantState {
  /** 1 to 5. */
  level: number;
  levelName: PlantLevelName;
  state: PlantStateValue;
  /** Absent before the first completed session. */
  lastEvent?: PlantEvent;
}

/** One day of the grid (BR14.1, BR14.2). */
export interface StudyDay {
  date: string;
  studied: boolean;
  isToday: boolean;
  isFuture: boolean;
}

/** Response of `GET /api/progress` (C4 as U4 changes it, functional-spec.md). */
export interface ProgressView {
  plant: PlantState;
  days: StudyDay[];
}

/** Response of `GET /api/sessions/last-closing-note` (C3). */
export interface LastClosedNote {
  closingNote: string;
  closedAt: string;
  sessionId: string;
}
