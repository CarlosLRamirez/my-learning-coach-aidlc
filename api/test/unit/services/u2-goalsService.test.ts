import { describe, expect, it } from 'vitest';
import { createGoalsService, GOAL_MESSAGES } from '../../../src/services/goalsService';
import { AppError } from '../../../src/http/errors';
import { ConditionFailedError } from '../../../src/repo/db';
import { belongsToGoal, childId } from '../../../src/domain/ids';
import type { ActiveGoalAggregate, GoalView } from '../../../src/domain/entities';
import { buildGoal, buildGoalFromInterest, buildGoalWithProgress } from '../../fixtures';
import { fakeClock, fakeGoalsRepo, sequentialIds, sequentialUlids } from './fakes';

function setup(initial: ActiveGoalAggregate | null = buildGoal()) {
  const repo = fakeGoalsRepo(initial);
  const clock = fakeClock();
  const service = createGoalsService({
    goalsRepo: repo,
    clock,
    newId: sequentialIds('goal'),
    newUlid: sequentialUlids(),
  });
  return { service, repo, clock, goalId: initial?.goal.goalId ?? '' };
}

async function rejection(promise: Promise<unknown>): Promise<AppError> {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(AppError);
  return error as AppError;
}

const view = (response: { body: unknown }) => response.body as GoalView;

const newGoalBody = {
  name: 'Curso de Go',
  doneDefinition: 'Terminar el curso',
  deadline: '2027-06-30',
  milestones: ['Módulo 1'],
};

describe('goalsService U2', () => {
  it('edits only the fields sent and Inicio reads the new values (BR5.1)', async () => {
    const { service, goalId } = setup();
    const response = await service.updateGoal(goalId, { name: ' CKA 2027 ' });

    expect(response.status).toBe(200);
    expect(view(response)).toMatchObject({ name: 'CKA 2027', deadline: '2027-03-31' });
    expect(view(await service.getActiveGoal())).toMatchObject({ name: 'CKA 2027' });
    const invalid = await rejection(service.updateGoal(goalId, { deadline: 'mañana' }));
    expect(invalid.status).toBe(400);
  });

  it('only the active goal is edited: waiting or finished answer 409, unknown 404 (BR8.3, BR5.7)', async () => {
    const waiting = setup(buildGoalWithProgress(2, 1, { status: 'waiting' }));
    const paused = await rejection(waiting.service.updateGoal(waiting.goalId, { name: 'x' }));
    expect(paused).toMatchObject({ status: 409, code: 'GOAL_NOT_EDITABLE' });

    const done = setup(buildGoalWithProgress(2, 2, { status: 'finished' }));
    const finished = await rejection(done.service.addMilestone(done.goalId, { title: 'x' }));
    expect(finished).toMatchObject({
      code: 'GOAL_NOT_EDITABLE',
      message: GOAL_MESSAGES.finishedReadOnly,
    });

    const unknown = await rejection(done.service.updateGoal('nope', { name: 'x' }));
    expect(unknown).toMatchObject({ status: 404, code: 'GOAL_NOT_FOUND' });
  });

  it('a new milestone goes last with the goal prefix in its id (BR8.4, NFR1.15)', async () => {
    const { service, goalId } = setup();
    const response = await service.addMilestone(goalId, { title: 'Repaso final' });

    expect(response.status).toBe(201);
    const milestones = view(response).milestones;
    expect(milestones.map((m) => m.title).at(-1)).toBe('Repaso final');
    expect(belongsToGoal(milestones.at(-1)!.milestoneId, goalId)).toBe(true);
    expect(view(response).progress).toEqual({ completed: 0, total: 5, percent: 0 });
  });

  it('refuses the 41st milestone with LIMIT_REACHED and writes nothing (NFR3.5)', async () => {
    const { service, repo, goalId } = setup(buildGoalWithProgress(40, 0));
    const error = await rejection(service.addMilestone(goalId, { title: 'Uno más' }));

    expect(error).toMatchObject({
      status: 409,
      code: 'LIMIT_REACHED',
      message: GOAL_MESSAGES.milestoneLimit,
    });
    expect(repo.writes).toHaveLength(0);
  });

  it('unmarking a milestone lowers the progress from 2 of 4 to 1 of 4 (AC2.2.3, BR5.3)', async () => {
    const aggregate = buildGoalWithProgress(4, 2);
    const { service, goalId } = setup(aggregate);
    const second = aggregate.milestones[1]!.milestoneId;

    const unmarked = await service.updateMilestone(goalId, second, { completed: false });
    expect(view(unmarked).progress).toEqual({ completed: 1, total: 4, percent: 25 });
    const renamed = await service.updateMilestone(goalId, second, { title: 'Lab 2 bis' });
    expect(view(renamed).milestones[1]).toMatchObject({ title: 'Lab 2 bis', completed: false });

    const foreign = childId('11111111-2222-4333-8444-555555555555');
    expect(
      (await rejection(service.updateMilestone(goalId, foreign, { completed: true }))).status,
    ).toBe(404);
  });

  it('never removes the last milestone; removing another recalculates progress (BR5.2)', async () => {
    const aggregate = buildGoalWithProgress(2, 1);
    const { service, goalId } = setup(aggregate);

    const removed = await service.removeMilestone(goalId, aggregate.milestones[0]!.milestoneId);
    expect(view(removed).progress).toEqual({ completed: 0, total: 1, percent: 0 });
    const last = await rejection(
      service.removeMilestone(goalId, aggregate.milestones[1]!.milestoneId),
    );
    expect(last).toMatchObject({
      status: 409,
      code: 'LAST_MILESTONE',
      message: 'La meta necesita al menos un hito',
    });
  });

  it('adds and removes sources (BR7.1, BR7.2)', async () => {
    const { service, goalId } = setup();
    const added = await service.addSource(goalId, { name: 'Curso de KodeKloud' });
    expect(added.status).toBe(201);
    const [source] = view(added).sources;
    expect(source?.name).toBe('Curso de KodeKloud');

    const removed = await service.removeSource(goalId, source!.sourceId);
    expect(view(removed).sources).toEqual([]);
    const blank = await rejection(service.addSource(goalId, { name: '  ' }));
    expect(Object.keys(blank.fields ?? {})).toEqual(['name']);
  });

  it('finishes only with every milestone completed and no active session (BR5.6, NFR2.10)', async () => {
    const pending = setup(buildGoalWithProgress(3, 2));
    const notDone = await rejection(pending.service.finishGoal(pending.goalId));
    expect(notDone).toMatchObject({ status: 409, code: 'MILESTONES_PENDING' });
    const empty = setup(buildGoalFromInterest());
    expect((await rejection(empty.service.finishGoal(empty.goalId))).code).toBe(
      'MILESTONES_PENDING',
    );

    const ready = setup(buildGoalWithProgress(3, 3));
    ready.repo.state.activeSession = true;
    const busy = await rejection(ready.service.finishGoal(ready.goalId));
    expect(busy).toMatchObject({
      code: 'ACTIVE_SESSION',
      message: GOAL_MESSAGES.activeSessionOnFinish,
    });

    ready.repo.state.activeSession = false;
    const finished = await ready.service.finishGoal(ready.goalId);
    expect(view(finished)).toMatchObject({
      status: 'finished',
      finishedAt: '2026-11-27T15:00:00.000Z',
    });
    expect((await ready.service.listGoals({ status: 'finished' })).body).toEqual({
      goals: [
        { goalId: ready.goalId, name: 'Certificación CKA', finishedAt: '2026-11-27T15:00:00.000Z' },
      ],
    });
    expect((await rejection(ready.service.getActiveGoal())).status).toBe(404);
  });

  it('activating a waiting goal asks for confirmReplace and brings it back intact (BR6.4, AC2.5.3)', async () => {
    const paused = buildGoalWithProgress(5, 2, { name: 'Curso de Rust' });
    const { service, repo, clock, goalId } = setup(paused);
    await service.createGoal({ ...newGoalBody, confirmReplace: true });
    expect(repo.goals.get(goalId)?.goal.status).toBe('waiting');

    const unconfirmed = await rejection(service.activateGoal(goalId, {}));
    expect(unconfirmed).toMatchObject({ status: 409, code: 'ACTIVE_GOAL_EXISTS' });
    clock.advance(60_000);
    const back = await service.activateGoal(goalId, { confirmReplace: true });

    expect(view(back)).toMatchObject({
      status: 'active',
      progress: { completed: 2, total: 5, percent: 40 },
      readyToStudy: true,
    });
    const waiting = (await service.listGoals({ status: 'waiting' })).body as {
      goals: { name: string }[];
    };
    expect(waiting.goals.map((goal) => goal.name)).toEqual(['Curso de Go']);
    expect((await rejection(service.activateGoal(goalId, {}))).code).toBe('GOAL_NOT_EDITABLE');
  });

  it('creating with confirmReplace reads again once when the progress copy went stale', async () => {
    const { service, repo, goalId } = setup(buildGoalWithProgress(3, 1));
    const realCreate = repo.createGoal.bind(repo);
    let attempts = 0;
    repo.createGoal = async (...args) => {
      attempts += 1;
      if (attempts === 1) throw new ConditionFailedError('SNAPSHOT_STALE');
      return realCreate(...args);
    };

    const created = await service.createGoal({ ...newGoalBody, confirmReplace: true });
    expect(created.status).toBe(201);
    expect(attempts).toBe(2);
    expect(repo.goals.get(goalId)?.goal.status).toBe('waiting');
    const invalid = await rejection(service.listGoals({ status: 'active' }));
    expect(invalid.status).toBe(400);
  });
});
