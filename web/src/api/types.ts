// Shapes of contracts C2 and C3 as the browser reads them (unknown fields are ignored).

export interface Progress {
  completed: number;
  total: number;
  percent: number;
}

export interface Milestone {
  milestoneId: string;
  title: string;
  completed: boolean;
}

export interface Source {
  sourceId: string;
  name: string;
}

export interface Goal {
  goalId: string;
  name: string;
  /** Null only for a goal activated from an interest, until it is completed (U2). */
  doneDefinition: string | null;
  deadline: string | null;
  status: 'active' | 'waiting' | 'finished';
  milestones: Milestone[];
  sources: Source[];
  progress: Progress;
  readyToStudy: boolean;
  finishedAt?: string;
}

/** One entry of the "En espera" list: an interest or a paused goal (U2, Q2). */
export type WaitlistItem =
  | { kind: 'interest'; interestId: string; title: string; createdAt: string }
  | { kind: 'goal'; goalId: string; name: string; waitingSince: string; progress: Progress };

export interface FinishedGoal {
  goalId: string;
  name: string;
  finishedAt: string;
}

/** U3 (BR9.2): phases of the Pomodoro. */
export type PomodoroPhase = 'work' | 'break' | 'longBreak';
/** U3: why the session is paused: the user, "¿Sigues ahí?" (BR9.6) or a resume (BR11.2). */
export type PauseReason = 'user' | 'idleCheck' | 'resume';

export interface Session {
  sessionId: string;
  status: 'active' | 'completed' | 'discarded';
  todayGoal: string;
  sourceId: string | null;
  notes: string;
  workSecondsAccumulated: number;
  startedAt: string;
  closingNote?: string;
  goalMet?: boolean;
  closedAt?: string;
  closedLocalDay?: string;
  // ---- U3 additions to C3. Optional here because readers ignore what they do not know and a
  // response of an older server lacks them; sessionSync reads them with the defaults of BR9.1.
  pomodoroPhase?: PomodoroPhase;
  pomodoroCycle?: number;
  phaseRemainingSeconds?: number;
  paused?: boolean;
  pauseReason?: PauseReason;
  ownerTabId?: string;
  revision?: number;
  discardedAt?: string;
  /** BR11.5: the source's name, or "Fuente eliminada"; absent without a source. */
  sourceName?: string;
  /** Only in a take-over answer: the server kept its notes, newer than this tab's (BR10.5). */
  notesKept?: boolean;
}

// ---- U4: contract C4 as functional-spec.md changes it (computed by the server, never stored). ----

export type PlantLevelName = 'semilla' | 'brote' | 'plantaPequena' | 'planta' | 'plantaEnFlor';
export type PlantStateValue = 'alive' | 'withered' | 'revived';
export type PlantEvent = 'grew' | 'kept' | 'revived' | 'maxed';

export interface PlantState {
  /** 1 to 5. */
  level: number;
  levelName: PlantLevelName;
  state: PlantStateValue;
  /** What the last completed session did; absent before the first one. */
  lastEvent?: PlantEvent;
}

export interface StudyDay {
  date: string;
  studied: boolean;
  isToday: boolean;
  isFuture: boolean;
}

/** `GET /api/progress?today=`: the plant and three Monday-to-Sunday weeks (21 days). */
export interface ProgressView {
  plant: PlantState;
  days: StudyDay[];
}

export interface LastClosingNote {
  closingNote: string;
  closedAt: string;
}

export interface CreateGoalInput {
  name: string;
  doneDefinition: string;
  deadline: string;
  milestones: string[];
  /** U2: replaces the active goal, which moves to the waitlist (BR6.4). */
  confirmReplace?: boolean;
}

export interface UpdateGoalInput {
  name?: string;
  doneDefinition?: string;
  deadline?: string;
}

export interface UpdateMilestoneInput {
  title?: string;
  completed?: boolean;
}

export interface SaveNotesInput {
  notes: string;
  workSecondsAccumulated: number;
  clientUpdatedAt: string;
}

/** U3: body of the autosave (`PATCH /api/sessions/{id}`), with the clock, the tab and its revision. */
export interface AutosaveInput extends SaveNotesInput {
  pomodoroPhase: PomodoroPhase;
  pomodoroCycle: number;
  phaseRemainingSeconds: number;
  paused: boolean;
  pauseReason?: PauseReason;
  tabId: string;
  baseRevision: number;
  takeOver?: boolean;
}

export interface CloseSessionInput {
  closingNote: string;
  goalMet: boolean;
  closedLocalDay: string;
  completedMilestoneIds: string[];
}
