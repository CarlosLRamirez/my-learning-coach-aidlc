// Pomodoro phases and durations of BR9.2, as pure functions. The server uses them to validate the
// clock state that the browser sends (NFR1.19): a known phase, a cycle from 1 to 4 that fits the
// phase, and remaining seconds within the phase's duration. The browser has its own copy of the
// sequence in web/src/session/pomodoroClock.ts.
import type { PomodoroPhase } from './entities';

export const CYCLES = 4;

/** Duration of each phase in seconds: 25:00, 5:00 and 15:00. */
export const PHASE_SECONDS: Readonly<Record<PomodoroPhase, number>> = {
  work: 25 * 60,
  break: 5 * 60,
  longBreak: 15 * 60,
};

export const PHASES: readonly PomodoroPhase[] = ['work', 'break', 'longBreak'];

export interface PhaseState {
  phase: PomodoroPhase;
  cycle: number;
}

/** BR9.1: a new session starts on work, cycle 1 of 4, at 25:00. */
export const INITIAL_PHASE: Readonly<PhaseState & { remainingSeconds: number }> = {
  phase: 'work',
  cycle: 1,
  remainingSeconds: PHASE_SECONDS.work,
};

export function isPomodoroPhase(value: unknown): value is PomodoroPhase {
  return typeof value === 'string' && (PHASES as readonly string[]).includes(value);
}

/**
 * BR9.2: work → break in every cycle; after the break of cycles 1 to 3 the next cycle's work;
 * after the break of cycle 4 the long break; after the long break, work of cycle 1.
 */
export function nextPhase({ phase, cycle }: PhaseState): PhaseState {
  if (phase === 'work') return { phase: 'break', cycle };
  if (phase === 'break') {
    return cycle < CYCLES ? { phase: 'work', cycle: cycle + 1 } : { phase: 'longBreak', cycle };
  }
  return { phase: 'work', cycle: 1 };
}

/** A phase and cycle pair that the sequence can reach: the long break only in cycle 4. */
export function isValidPhase({ phase, cycle }: PhaseState): boolean {
  if (!isPomodoroPhase(phase) || !Number.isInteger(cycle) || cycle < 1 || cycle > CYCLES) {
    return false;
  }
  return phase !== 'longBreak' || cycle === CYCLES;
}

/** True when the remaining seconds fit the phase: 0 up to the phase's full duration. */
export function isValidRemaining(phase: PomodoroPhase, remainingSeconds: number): boolean {
  return (
    Number.isInteger(remainingSeconds) &&
    remainingSeconds >= 0 &&
    remainingSeconds <= PHASE_SECONDS[phase]
  );
}

/** The whole clock state is valid (phase, cycle and remaining seconds). */
export function isValidClockState(state: PhaseState & { remainingSeconds: number }): boolean {
  return isValidPhase(state) && isValidRemaining(state.phase, state.remainingSeconds);
}
