// Pomodoro clock of P3 (BR9.1-BR9.6, NFR5.11). It keeps the monotonic instant (performance.now)
// at which the running phase was last measured and the milliseconds that were left then, so the
// remaining time is a subtraction of instants and never a count of ticks: it does not drift in a
// background tab and ignores changes of the computer's clock (BR9.5, AC4.3.2). When the tab comes
// back after several phases, `advance` moves through all of them at once and counts as studied
// only the time that fell into work phases. The phase sequence mirrors api/src/domain/pomodoro.ts.
import type { PauseReason, PomodoroPhase } from '../api/types';

export const CYCLES = 4;

export const PHASE_SECONDS: Readonly<Record<PomodoroPhase, number>> = {
  work: 25 * 60,
  break: 5 * 60,
  longBreak: 15 * 60,
};

export interface ClockState {
  phase: PomodoroPhase;
  /** 1 to 4. */
  cycle: number;
  /** Whole seconds left in the phase, rounded up (25:00 right at the start). */
  remainingSeconds: number;
  /** Seconds of work without pause (BR9.5), rounded down. */
  workSeconds: number;
  paused: boolean;
  pauseReason?: PauseReason;
}

/** What happened while advancing: a new phase, or the automatic pause of BR9.6. */
export type ClockEvent =
  { type: 'phase'; phase: PomodoroPhase; cycle: number } | { type: 'idleCheck' };

export interface PomodoroClock {
  /** Moves the clock to now and returns what happened since the last call. */
  advance(): ClockEvent[];
  /** The state at the last `advance` (call it first to read the present). */
  state(): ClockState;
  /** BR9.4: stops the phase and the study time. */
  pause(reason: PauseReason): void;
  /** BR9.4: continues where it was ("Reanudar", "Sigo aquí"). */
  resume(): void;
}

export const INITIAL_CLOCK: Readonly<ClockState> = {
  phase: 'work',
  cycle: 1,
  remainingSeconds: PHASE_SECONDS.work,
  workSeconds: 0,
  paused: false,
};

/** BR9.2: work → break; break of cycles 1-3 → next work; break of cycle 4 → long break → work 1. */
export function nextPhase(
  phase: PomodoroPhase,
  cycle: number,
): { phase: PomodoroPhase; cycle: number } {
  if (phase === 'work') return { phase: 'break', cycle };
  if (phase === 'break') {
    return cycle < CYCLES ? { phase: 'work', cycle: cycle + 1 } : { phase: 'longBreak', cycle };
  }
  return { phase: 'work', cycle: 1 };
}

/** The text of the phase, never only a colour (NFR4.3): "Trabajo, ciclo 2 de 4". */
export function phaseLabel(phase: PomodoroPhase, cycle: number): string {
  if (phase === 'work') return `Trabajo, ciclo ${cycle} de ${CYCLES}`;
  return phase === 'break' ? 'Descanso' : 'Descanso largo';
}

/** "18:42". */
export function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  return `${String(minutes).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

export interface ClockOptions {
  initial?: Partial<ClockState>;
  /** Monotonic milliseconds; performance.now by default. */
  now?: () => number;
}

function clampRemaining(phase: PomodoroPhase, seconds: number | undefined): number {
  const full = PHASE_SECONDS[phase];
  if (seconds === undefined || !Number.isFinite(seconds)) return full;
  return Math.min(full, Math.max(0, seconds));
}

export function createPomodoroClock(options: ClockOptions = {}): PomodoroClock {
  const now = options.now ?? (() => performance.now());
  const start = { ...INITIAL_CLOCK, ...options.initial };
  let phase = start.phase;
  let cycle = start.cycle;
  let remainingMs = clampRemaining(phase, start.remainingSeconds) * 1000;
  let workMs = Math.max(0, start.workSeconds) * 1000;
  let paused = start.paused;
  let pauseReason: PauseReason | undefined = start.paused ? start.pauseReason : undefined;
  /** Instant of the last measurement while running; null while paused. */
  let anchor: number | null = paused ? null : now();

  /** Ends the running phase: its rest counts as work if it was work, then the next one starts. */
  function finishPhase(events: ClockEvent[]): boolean {
    if (phase === 'work') workMs += remainingMs;
    const wasLongBreak = phase === 'longBreak';
    ({ phase, cycle } = nextPhase(phase, cycle));
    remainingMs = PHASE_SECONDS[phase] * 1000;
    events.push({ type: 'phase', phase, cycle });
    if (!wasLongBreak) return false;
    // BR9.6: after each long break the session pauses itself and asks "¿Sigues ahí?".
    paused = true;
    pauseReason = 'idleCheck';
    anchor = null;
    events.push({ type: 'idleCheck' });
    return true;
  }

  function advance(): ClockEvent[] {
    const events: ClockEvent[] = [];
    if (paused || anchor === null) return events;
    const at = now();
    // A monotonic clock never goes back; guard anyway so the time never decreases.
    let elapsed = Math.max(0, at - anchor);
    while (elapsed >= remainingMs) {
      elapsed -= remainingMs;
      if (finishPhase(events)) return events;
    }
    remainingMs -= elapsed;
    if (phase === 'work') workMs += elapsed;
    anchor = at;
    return events;
  }

  return {
    advance,

    state() {
      return {
        phase,
        cycle,
        remainingSeconds: Math.ceil(remainingMs / 1000),
        workSeconds: Math.floor(workMs / 1000),
        paused,
        ...(paused && pauseReason ? { pauseReason } : {}),
      };
    },

    pause(reason) {
      if (paused) return; // already stopped: keep why it stopped first
      advance();
      if (paused) return; // the long break ended right now: already paused with idleCheck
      paused = true;
      pauseReason = reason;
      anchor = null;
    },

    resume() {
      if (!paused) return;
      paused = false;
      pauseReason = undefined;
      anchor = now();
    },
  };
}
