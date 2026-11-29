import { describe, expect, it } from 'vitest';
import {
  createWaitlistService,
  mergeWaitlist,
  WAITLIST_MESSAGES,
} from '../../../src/services/waitlistService';
import { AppError } from '../../../src/http/errors';
import { ConditionFailedError } from '../../../src/repo/db';
import type { ActiveGoalAggregate, GoalView, WaitlistEntry } from '../../../src/domain/entities';
import { buildGoal, buildGoalWithProgress } from '../../fixtures';
import { fakeClock, fakeGoalsRepo, sequentialIds, sequentialUlids } from './fakes';

function setup(initial: ActiveGoalAggregate | null = null) {
  const repo = fakeGoalsRepo(initial);
  const clock = fakeClock();
  const service = createWaitlistService({
    goalsRepo: repo,
    clock,
    newId: sequentialIds('goal'),
    newUlid: sequentialUlids(),
  });
  return { service, repo, clock };
}

async function rejection(promise: Promise<unknown>): Promise<AppError> {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(AppError);
  return error as AppError;
}

const items = (response: { body: unknown }) => (response.body as { items: WaitlistEntry[] }).items;

describe('waitlistService', () => {
  it('starts empty, adds interests at the end and removes them (BR6.1, BR6.2)', async () => {
    const { service, clock } = setup();
    expect(items(await service.list())).toEqual([]);

    const first = await service.add({ title: ' Aprender Rust ' });
    clock.advance(1000);
    await service.add({ title: 'Go concurrente' });
    expect(first.status).toBe(201);
    expect(
      items(await service.list()).map((entry) => entry.kind === 'interest' && entry.title),
    ).toEqual(['Aprender Rust', 'Go concurrente']);

    const { interestId } = first.body as { interestId: string };
    await service.remove(interestId);
    expect(items(await service.list())).toHaveLength(1);
  });

  it('refuses an empty interest with the reason and a full list with LIMIT_REACHED (BR6.2, NFR3.5)', async () => {
    const { service, repo } = setup();
    const empty = await rejection(service.add({ title: '   ' }));
    expect(empty.fields).toEqual({ title: 'Escribe el interés antes de agregarlo.' });

    repo.addInterest = async () => {
      throw new ConditionFailedError('LIMIT_REACHED');
    };
    const full = await rejection(service.add({ title: 'Uno más' }));
    expect(full).toMatchObject({
      status: 409,
      code: 'LIMIT_REACHED',
      message: WAITLIST_MESSAGES.limit,
    });
  });

  it('mixes interests and paused goals with their progress, oldest first (BR6.3, Q2)', () => {
    const merged = mergeWaitlist(
      [{ interestId: '01JB', title: 'Rust', createdAt: '2026-11-20T10:00:00.000Z' }],
      [
        {
          kind: 'goal',
          goalId: 'g-1',
          name: 'Curso de Go',
          waitingSince: '2026-11-10T10:00:00.000Z',
          progress: { completed: 2, total: 5, percent: 40 },
        },
      ],
    );
    expect(merged.map((entry) => entry.kind)).toEqual(['goal', 'interest']);
    expect(merged[0]).toMatchObject({ progress: { completed: 2, total: 5 } });
  });

  it('activating an interest with an active goal needs confirmReplace; then that goal waits (BR6.4, BR6.6)', async () => {
    const current = buildGoalWithProgress(4, 1);
    const { service, repo } = setup(current);
    const added = await service.add({ title: 'Aprender Rust' });
    const { interestId } = added.body as { interestId: string };

    const unconfirmed = await rejection(service.activate(interestId, {}));
    expect(unconfirmed).toMatchObject({ status: 409, code: 'ACTIVE_GOAL_EXISTS' });

    const activated = await service.activate(interestId, { confirmReplace: true });
    expect(activated.status).toBe(201);
    expect(activated.body as GoalView).toMatchObject({
      name: 'Aprender Rust',
      doneDefinition: null,
      deadline: null,
      milestones: [],
      readyToStudy: false,
    });
    expect(repo.goals.get(current.goal.goalId)?.goal.status).toBe('waiting');
    const list = items(await service.list());
    expect(list).toEqual([
      expect.objectContaining({
        kind: 'goal',
        goalId: current.goal.goalId,
        progress: { completed: 1, total: 4, percent: 25 },
      }),
    ]);
  });

  it('an unknown interest answers 404; with an active session nothing changes (BR6.7)', async () => {
    const { service, repo } = setup(buildGoal());
    expect((await rejection(service.remove('not-a-ulid'))).status).toBe(404);
    expect((await rejection(service.activate('01J00000000000000000000099', {}))).status).toBe(404);

    const { interestId } = (await service.add({ title: 'Rust' })).body as { interestId: string };
    repo.state.activeSession = true;
    const busy = await service
      .activate(interestId, { confirmReplace: true })
      .catch((e: unknown) => e);
    // The rule rejection travels as a ConditionFailedError; the router answers 409 ACTIVE_SESSION.
    expect(busy).toBeInstanceOf(ConditionFailedError);
    expect((busy as ConditionFailedError).reason).toBe('ACTIVE_SESSION');
    expect(items(await service.list())).toEqual([
      expect.objectContaining({ kind: 'interest', interestId }),
    ]);
  });
});
