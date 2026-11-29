import { describe, expect, it } from 'vitest';
import { computeProgress } from '../../../src/domain/progress';
import { isValidClosingNote } from '../../../src/domain/closingNote';
import {
  ACTIVE_GOAL_SK,
  ACTIVE_SESSION_SK,
  LAST_CLOSED_SK,
  USER_PK,
  goalSk,
  idempotencySk,
  key,
  milestoneSk,
  sessionSk,
  sourceSk,
} from '../../../src/domain/keys';

const milestones = (completed: number, total: number) =>
  Array.from({ length: total }, (_, index) => ({ completed: index < completed }));

describe('BR2.3 progress', () => {
  it('is 0 % with 0 of 4 milestones, and 0 when there are no milestones', () => {
    expect(computeProgress(milestones(0, 4))).toEqual({ completed: 0, total: 4, percent: 0 });
    expect(computeProgress([])).toEqual({ completed: 0, total: 0, percent: 0 });
  });

  it('is 25 % with 1 of 4 milestones', () => {
    expect(computeProgress(milestones(1, 4))).toEqual({ completed: 1, total: 4, percent: 25 });
  });

  it('rounds down: 3 of 4 is 75 %, 2 of 3 is 66 %', () => {
    expect(computeProgress(milestones(3, 4)).percent).toBe(75);
    expect(computeProgress(milestones(2, 3)).percent).toBe(66);
  });
});

describe('BR3.5 closing note', () => {
  it('rejects "ab" and "¡ñu!": only 2 letters each (ñ counts as a letter, ¡ and ! do not)', () => {
    expect(isValidClosingNote('ab')).toBe(false);
    expect(isValidClosingNote('¡ñu!')).toBe(false);
  });

  it('rejects a note with only spaces or punctuation', () => {
    expect(isValidClosingNote('   ')).toBe(false);
    expect(isValidClosingNote('¡¿...?!')).toBe(false);
  });

  it('accepts "a1b": letters of any script and digits count', () => {
    expect(isValidClosingNote('a1b')).toBe(true);
    expect(isValidClosingNote('¡ñuá!')).toBe(true);
    expect(isValidClosingNote('Terminé el lab de Ingress')).toBe(true);
  });
});

describe('key schema', () => {
  it('builds the sort keys of scalability-design.md under the fixed partition key', () => {
    expect(key(goalSk('g1'))).toEqual({ PK: USER_PK, SK: 'GOAL#g1' });
    expect(USER_PK).toBe('USER');
    expect(milestoneSk('g1', 'm1')).toBe('GOAL#g1#MS#m1');
    expect(sourceSk('g1', 's1')).toBe('GOAL#g1#SRC#s1');
    expect(sessionSk('2026-11-27T10:00:00.000Z', 's9')).toBe('SESSION#2026-11-27T10:00:00.000Z#s9');
    expect(idempotencySk('k-1')).toBe('IDEMP#k-1');
    expect([ACTIVE_GOAL_SK, ACTIVE_SESSION_SK, LAST_CLOSED_SK]).toEqual([
      'ACTIVE_GOAL',
      'ACTIVE_SESSION',
      'LAST_CLOSED',
    ]);
  });
});
