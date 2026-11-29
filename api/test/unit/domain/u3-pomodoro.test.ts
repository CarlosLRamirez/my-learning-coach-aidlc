import { describe, expect, it } from 'vitest';
import {
  CYCLES,
  INITIAL_PHASE,
  PHASE_SECONDS,
  isValidClockState,
  isValidPhase,
  isValidRemaining,
  nextPhase,
  type PhaseState,
} from '../../../src/domain/pomodoro';

describe('Pomodoro sequence (BR9.1, BR9.2)', () => {
  it('starts on work, cycle 1 of 4, at 25:00 (BR9.1)', () => {
    expect(INITIAL_PHASE).toEqual({ phase: 'work', cycle: 1, remainingSeconds: 1500 });
    expect(CYCLES).toBe(4);
  });

  it('lasts 25:00 for work, 5:00 for a break and 15:00 for the long break', () => {
    expect(PHASE_SECONDS).toEqual({ work: 1500, break: 300, longBreak: 900 });
  });

  it('runs cycles 1 to 4, the long break after the break of cycle 4, and back to work of cycle 1', () => {
    const sequence: PhaseState[] = [];
    let state: PhaseState = { phase: INITIAL_PHASE.phase, cycle: INITIAL_PHASE.cycle };
    for (let step = 0; step < 10; step += 1) {
      sequence.push(state);
      state = nextPhase(state);
    }
    expect(sequence.map(({ phase, cycle }) => `${phase}:${cycle}`)).toEqual([
      'work:1',
      'break:1',
      'work:2',
      'break:2',
      'work:3',
      'break:3',
      'work:4',
      'break:4',
      'longBreak:4',
      'work:1',
    ]);
  });

  it('accepts every phase a cycle can reach and refuses the long break outside cycle 4', () => {
    for (let cycle = 1; cycle <= 4; cycle += 1) {
      expect(isValidPhase({ phase: 'work', cycle })).toBe(true);
      expect(isValidPhase({ phase: 'break', cycle })).toBe(true);
    }
    expect(isValidPhase({ phase: 'longBreak', cycle: 4 })).toBe(true);
    expect(isValidPhase({ phase: 'longBreak', cycle: 3 })).toBe(false);
  });

  it('refuses cycles outside 1 to 4 and unknown phases', () => {
    expect(isValidPhase({ phase: 'work', cycle: 0 })).toBe(false);
    expect(isValidPhase({ phase: 'work', cycle: 5 })).toBe(false);
    expect(isValidPhase({ phase: 'work', cycle: 1.5 })).toBe(false);
    expect(isValidPhase({ phase: 'nap' as never, cycle: 1 })).toBe(false);
  });

  it('accepts remaining seconds from 0 to the phase duration only', () => {
    expect(isValidRemaining('work', 0)).toBe(true);
    expect(isValidRemaining('work', 1500)).toBe(true);
    expect(isValidRemaining('work', 1501)).toBe(false);
    expect(isValidRemaining('longBreak', 900)).toBe(true);
    expect(isValidRemaining('break', -1)).toBe(false);
    expect(isValidClockState({ phase: 'break', cycle: 4, remainingSeconds: 120 })).toBe(true);
    expect(isValidClockState({ phase: 'break', cycle: 4, remainingSeconds: 301 })).toBe(false);
  });
});
