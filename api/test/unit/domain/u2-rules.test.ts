import { describe, expect, it } from 'vitest';
import {
  ULID_LENGTH,
  belongsToGoal,
  childId,
  createUlidFactory,
  isUlid,
  ulid,
} from '../../../src/domain/ids';
import { daysOverdue, isReadyToStudy } from '../../../src/domain/readiness';
import {
  WAITLIST_COUNT_SK,
  goalStatusPrefix,
  goalStatusSk,
  waitlistSk,
} from '../../../src/domain/keys';

const GOAL_ID = '6f1c2b8e-4d3a-4b5c-9e7f-0a1b2c3d4e5f';

describe('U2 ids (NFR1.15, NFR9.4)', () => {
  it('builds milestone and source ids as <goalId>-<ULID>', () => {
    const id = childId(GOAL_ID);
    expect(id.startsWith(`${GOAL_ID}-`)).toBe(true);
    expect(isUlid(id.slice(GOAL_ID.length + 1))).toBe(true);
    expect(id).toHaveLength(GOAL_ID.length + 1 + ULID_LENGTH);
    expect(id.length).toBeLessThanOrEqual(64);
  });

  it('belongsToGoal accepts only the prefix of that goal followed by a ULID', () => {
    const other = '11111111-2222-4333-8444-555555555555';
    expect(belongsToGoal(childId(GOAL_ID), GOAL_ID)).toBe(true);
    expect(belongsToGoal(childId(other), GOAL_ID)).toBe(false);
    expect(belongsToGoal(`${GOAL_ID}-1`, GOAL_ID)).toBe(false);
    expect(belongsToGoal('m-1', GOAL_ID)).toBe(false);
    expect(belongsToGoal(childId(GOAL_ID), '')).toBe(false);
  });

  it('ULIDs from one factory sort in generation order, also within one millisecond', () => {
    const next = createUlidFactory(() => 1_795_791_600_000);
    const sameMs = Array.from({ length: 50 }, () => next());
    expect([...sameMs].sort()).toEqual(sameMs);
    const later = next(1_795_791_600_001);
    expect(later > sameMs.at(-1)!).toBe(true);
    expect(isUlid(ulid())).toBe(true);
    expect(() => createUlidFactory()(-1)).toThrow(RangeError);
  });
});

describe('U2 keys (scalability-design.md)', () => {
  it('builds the new sort keys', () => {
    expect(waitlistSk('01J')).toBe('WAITLIST#01J');
    expect(WAITLIST_COUNT_SK).toBe('WAITLIST_COUNT');
    expect(goalStatusSk('waiting', 'g1')).toBe('GOALSTATUS#waiting#g1');
    expect(goalStatusSk('finished', 'g1')).toBe('GOALSTATUS#finished#g1');
    expect(goalStatusPrefix('waiting')).toBe('GOALSTATUS#waiting#');
  });
});

describe('readyToStudy (BR6.6)', () => {
  it('needs a definition, a deadline and at least one milestone', () => {
    const complete = { doneDefinition: 'Aprobar', deadline: '2027-03-31' };
    expect(isReadyToStudy(complete, 1)).toBe(true);
    expect(isReadyToStudy({ ...complete, doneDefinition: null }, 1)).toBe(false);
    expect(isReadyToStudy({ ...complete, deadline: null }, 1)).toBe(false);
    expect(isReadyToStudy({ ...complete, deadline: '' }, 3)).toBe(false);
    expect(isReadyToStudy(complete, 0)).toBe(false);
  });
});

describe('daysOverdue (BR5.4)', () => {
  it('is 0 on the deadline day and before it', () => {
    expect(daysOverdue('2026-11-27', '2026-11-27')).toBe(0);
    expect(daysOverdue('2026-12-01', '2026-11-27')).toBe(0);
  });

  it('counts local calendar days: yesterday is 1, ten days ago is 10, across months', () => {
    expect(daysOverdue('2026-11-26', '2026-11-27')).toBe(1);
    expect(daysOverdue('2026-11-17', '2026-11-27')).toBe(10);
    expect(daysOverdue('2026-10-31', '2026-11-01')).toBe(1);
    expect(daysOverdue(null, '2026-11-27')).toBe(0);
    expect(daysOverdue('31/10/2026', '2026-11-27')).toBe(0);
  });
});
