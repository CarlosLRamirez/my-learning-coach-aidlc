import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createPomodoroClock,
  formatClock,
  phaseLabel,
  type ClockState,
} from '../../src/session/pomodoroClock';

const MIN = 60 * 1000;

/** A clock over a simulated performance.now that the test moves by hand. */
function clockAt(initial?: Partial<ClockState>) {
  let nowMs = 10_000;
  const clock = createPomodoroClock({ now: () => nowMs, ...(initial ? { initial } : {}) });
  return {
    clock,
    /** Moves the monotonic time and lets the clock catch up. */
    advance(ms: number) {
      nowMs += ms;
      return clock.advance();
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('pomodoroClock (BR9.1-BR9.6, NFR5.11)', () => {
  it('starts on "Trabajo, ciclo 1 de 4" counting down from 25:00 (BR9.1, AC4.1.1)', () => {
    const { clock } = clockAt();
    const state = clock.state();
    expect(phaseLabel(state.phase, state.cycle)).toBe('Trabajo, ciclo 1 de 4');
    expect(formatClock(state.remainingSeconds)).toBe('25:00');
    expect(state).toMatchObject({ paused: false, workSeconds: 0 });
  });

  it('after 25 minutes moves alone to a 5:00 break and reports the change (AC4.1.2)', () => {
    const { clock, advance } = clockAt();
    expect(advance(25 * MIN - 1000)).toEqual([]);
    expect(formatClock(clock.state().remainingSeconds)).toBe('00:01');
    expect(advance(1000)).toEqual([{ type: 'phase', phase: 'break', cycle: 1 }]);
    expect(clock.state()).toMatchObject({
      phase: 'break',
      remainingSeconds: 300,
      workSeconds: 1500,
    });
    expect(phaseLabel('break', 1)).toBe('Descanso');
  });

  it('after the break of cycle 4 starts the 15:00 long break (AC4.1.3)', () => {
    const { clock, advance } = clockAt({ phase: 'work', cycle: 4, remainingSeconds: 60 });
    expect(advance(60 * 1000)).toEqual([{ type: 'phase', phase: 'break', cycle: 4 }]);
    expect(advance(5 * MIN)).toEqual([{ type: 'phase', phase: 'longBreak', cycle: 4 }]);
    expect(clock.state().remainingSeconds).toBe(900);
    expect(phaseLabel('longBreak', 4)).toBe('Descanso largo');
  });

  it('after the long break pauses itself with "¿Sigues ahí?" and nothing counts until resumed (BR9.6)', () => {
    const { clock, advance } = clockAt({ phase: 'longBreak', cycle: 4, remainingSeconds: 10 });
    expect(advance(10 * 1000)).toEqual([
      { type: 'phase', phase: 'work', cycle: 1 },
      { type: 'idleCheck' },
    ]);
    expect(clock.state()).toMatchObject({
      phase: 'work',
      cycle: 1,
      remainingSeconds: 1500,
      paused: true,
      pauseReason: 'idleCheck',
    });
    advance(40 * MIN);
    expect(clock.state()).toMatchObject({ remainingSeconds: 1500, workSeconds: 0 });

    clock.resume(); // "Sigo aquí"
    advance(MIN);
    expect(clock.state()).toMatchObject({ paused: false, remainingSeconds: 1440, workSeconds: 60 });
  });

  it('a 3-minute pause stops the phase and the study time; Reanudar continues where it was (AC4.1.4)', () => {
    const { clock, advance } = clockAt();
    advance(10 * MIN);
    clock.pause('user');
    advance(3 * MIN);
    expect(clock.state()).toMatchObject({
      paused: true,
      pauseReason: 'user',
      remainingSeconds: 900,
      workSeconds: 600,
    });
    clock.resume();
    advance(MIN);
    expect(clock.state()).toMatchObject({ paused: false, remainingSeconds: 840, workSeconds: 660 });
  });

  it('counts only work: two cycles with their breaks give 50 minutes (BR9.5, AC4.3.1)', () => {
    const { clock, advance } = clockAt();
    for (let minute = 0; minute < 60; minute += 1) advance(MIN);
    // 25 work + 5 break + 25 work + 5 break = 60 minutes on the clock, 50 of them studied.
    expect(clock.state()).toMatchObject({ phase: 'work', cycle: 3, workSeconds: 3000 });
  });

  it('ignores changes of the computer clock: only the monotonic time moves it (AC4.3.2)', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 27, 10, 0, 0));
    const { clock, advance } = clockAt();
    advance(5 * MIN);
    vi.setSystemTime(new Date(2026, 10, 27, 8, 0, 0)); // the computer goes back two hours
    advance(5 * MIN);
    vi.setSystemTime(new Date(2026, 10, 28, 10, 0, 0)); // and then one day forward
    advance(0);
    expect(clock.state()).toMatchObject({ workSeconds: 600, remainingSeconds: 900 });
  });

  it('back from the background, catches up several phases at once and counts only their work (NFR5.11)', () => {
    const { clock, advance } = clockAt();
    const events = advance(62 * MIN); // 25 work + 5 break + 25 work + 5 break + 2 work
    expect(events).toEqual([
      { type: 'phase', phase: 'break', cycle: 1 },
      { type: 'phase', phase: 'work', cycle: 2 },
      { type: 'phase', phase: 'break', cycle: 2 },
      { type: 'phase', phase: 'work', cycle: 3 },
    ]);
    expect(clock.state()).toMatchObject({
      phase: 'work',
      cycle: 3,
      remainingSeconds: 1380,
      workSeconds: 52 * 60,
    });
  });

  it('irregular ticks do not drift: the work phase ends at 25:00 within one second (NFR5.11)', () => {
    const { clock, advance } = clockAt();
    let elapsed = 0;
    const steps = [137, 1999, 13, 750, 4210, 333];
    for (let index = 0; elapsed < 25 * MIN - 5000; index += 1) {
      const step = steps[index % steps.length]!;
      advance(step);
      elapsed += step;
    }
    expect(clock.state().phase).toBe('work');
    const left = clock.state().remainingSeconds;
    expect(Math.abs(left - (25 * 60 - elapsed / 1000))).toBeLessThanOrEqual(1);
    advance(left * 1000);
    expect(clock.state()).toMatchObject({ phase: 'break', workSeconds: 1500 });
  });

  it('resumes from a saved state paused, keeping the phase, the seconds left and the time studied (BR11.2)', () => {
    const { clock, advance } = clockAt({
      phase: 'break',
      cycle: 2,
      remainingSeconds: 120,
      workSeconds: 3000,
      paused: true,
      pauseReason: 'resume',
    });
    advance(30 * MIN); // the app was closed: that time never counts
    expect(clock.state()).toEqual({
      phase: 'break',
      cycle: 2,
      remainingSeconds: 120,
      workSeconds: 3000,
      paused: true,
      pauseReason: 'resume',
    });
    clock.pause('user'); // already paused: the reason stays
    expect(clock.state().pauseReason).toBe('resume');
    expect(formatClock(3725)).toBe('62:05');
  });
});
