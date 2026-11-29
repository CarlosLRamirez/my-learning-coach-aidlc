import { describe, expect, it } from 'vitest';
import {
  autosaveSessionSchema,
  parseBody,
  startSessionSchema,
  type AutosaveSessionInput,
} from '../../../src/domain/schemas';
import { LIMITS } from '../../../src/domain/entities';
import { TAB_A } from '../../fixtures';

/** A full, valid autosave body of U3 (C3 additions); each test changes only what it checks. */
const validSave = (overrides: Record<string, unknown> = {}) => ({
  notes: 'Ingress con TLS',
  pomodoroPhase: 'work',
  pomodoroCycle: 2,
  phaseRemainingSeconds: 1122,
  workSecondsAccumulated: 1878,
  paused: false,
  clientUpdatedAt: '2026-11-27T15:31:18.000-05:00',
  tabId: TAB_A,
  baseRevision: 4,
  ...overrides,
});

describe('U3 schemas (NFR1.19)', () => {
  it('accepts a full autosave body with the clock state, the tab and its revision', () => {
    const parsed = parseBody(autosaveSessionSchema, validSave({ takeOver: true }));
    expect(parsed.ok).toBe(true);
    const data = (parsed as { data: AutosaveSessionInput }).data;
    expect(data).toMatchObject({ tabId: TAB_A, baseRevision: 4, takeOver: true, pomodoroCycle: 2 });
  });

  it('refuses a PATCH without tabId or baseRevision, the two fields U3 makes required', () => {
    const { tabId: _tab, baseRevision: _revision, ...withoutBoth } = validSave();
    const parsed = parseBody(autosaveSessionSchema, withoutBoth);
    expect(parsed.ok).toBe(false);
    expect(Object.keys(!parsed.ok ? parsed.fields : {}).sort()).toEqual(['baseRevision', 'tabId']);
  });

  it('refuses a tabId that is not a UUID and a negative or fractional baseRevision', () => {
    const badTab = parseBody(autosaveSessionSchema, validSave({ tabId: 'tab-1' }));
    expect(!badTab.ok && badTab.fields).toEqual({
      tabId: 'El identificador de la pestaña no es válido.',
    });
    expect(parseBody(autosaveSessionSchema, validSave({ baseRevision: -1 })).ok).toBe(false);
    expect(parseBody(autosaveSessionSchema, validSave({ baseRevision: 1.5 })).ok).toBe(false);
  });

  it('refuses a clock state outside the Pomodoro: remaining over the phase, a long break of cycle 2, a partial state', () => {
    const tooLong = parseBody(
      autosaveSessionSchema,
      validSave({ pomodoroPhase: 'break', phaseRemainingSeconds: 301 }),
    );
    expect(!tooLong.ok && tooLong.fields).toEqual({
      phaseRemainingSeconds: 'El estado del Pomodoro no es válido.',
    });
    const longBreakCycle2 = parseBody(
      autosaveSessionSchema,
      validSave({ pomodoroPhase: 'longBreak', pomodoroCycle: 2, phaseRemainingSeconds: 600 }),
    );
    expect(longBreakCycle2.ok).toBe(false);
    const { pomodoroCycle: _cycle, ...partial } = validSave();
    const incomplete = parseBody(autosaveSessionSchema, partial);
    expect(!incomplete.ok && incomplete.fields).toEqual({
      pomodoroPhase: 'Envía la fase, el ciclo y los segundos restantes juntos.',
    });
    expect(parseBody(autosaveSessionSchema, validSave({ pauseReason: 'lunch' })).ok).toBe(false);
  });

  it('caps notes at 20,000 characters, also with 4-byte characters (NFR1.19, NFR3.10)', () => {
    const atLimit = '😀'.repeat(LIMITS.notes / 2); // 2 UTF-16 units each: exactly 20,000
    expect(parseBody(autosaveSessionSchema, validSave({ notes: atLimit })).ok).toBe(true);
    const overLimit = parseBody(autosaveSessionSchema, validSave({ notes: 'a'.repeat(20001) }));
    expect(!overLimit.ok && overLimit.fields).toEqual({
      notes: 'Las notas admiten hasta 20000 caracteres.',
    });
  });

  it('POST /api/sessions accepts an optional UUID tabId and refuses any other value', () => {
    expect(parseBody(startSessionSchema, { todayGoal: 'Lab', tabId: TAB_A })).toEqual({
      ok: true,
      data: { todayGoal: 'Lab', tabId: TAB_A },
    });
    expect(parseBody(startSessionSchema, { todayGoal: 'Lab' }).ok).toBe(true);
    expect(parseBody(startSessionSchema, { todayGoal: 'Lab', tabId: 'x' }).ok).toBe(false);
  });
});
