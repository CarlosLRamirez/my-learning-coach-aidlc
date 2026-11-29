import { describe, expect, it, vi } from 'vitest';
import { createSessionsService, MESSAGES } from '../../../src/services/sessionsService';
import { AppError } from '../../../src/http/errors';
import { childId } from '../../../src/domain/ids';
import type { ActiveGoalAggregate, StudySession } from '../../../src/domain/entities';
import { buildGoalFromInterest, buildGoalWithProgress, buildSource } from '../../fixtures';
import { fakeClock, fakeGoalsRepo, fakeSessionsRepo, sequentialIds } from './fakes';

function setup(aggregate: ActiveGoalAggregate) {
  const goals = fakeGoalsRepo(aggregate);
  const sessionsRepo = fakeSessionsRepo({
    applyExtra: (items, closedAt) => goals.applyCompletions(items, closedAt),
  });
  const service = createSessionsService({
    sessionsRepo,
    goals,
    clock: fakeClock(),
    newId: sequentialIds('s'),
  });
  return { service, goals, sessionsRepo, goalId: aggregate.goal.goalId };
}

async function rejection(promise: Promise<unknown>): Promise<AppError> {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(AppError);
  return error as AppError;
}

const closeBody = (completedMilestoneIds: string[]) => ({
  closingNote: 'Terminé el lab',
  goalMet: true,
  closedLocalDay: '2026-11-27',
  completedMilestoneIds,
});

async function start(service: ReturnType<typeof setup>['service']) {
  return (await service.startSession({ todayGoal: 'Estudiar' })).body as StudySession;
}

describe('sessionsService U2', () => {
  it('starts with a source of the active goal and keeps its id (BR7.3, AC3.2.3)', async () => {
    const aggregate = buildGoalWithProgress(2, 0);
    const source = buildSource(aggregate.goal.goalId);
    const { service } = setup({ ...aggregate, sources: [source] });

    const response = await service.startSession({ todayGoal: 'Lab', sourceId: source.sourceId });
    expect(response.body).toMatchObject({
      sourceId: source.sourceId,
      goalId: aggregate.goal.goalId,
    });
  });

  it('refuses a source of another goal and a removed source of this goal with 400 (NFR1.15)', async () => {
    const aggregate = buildGoalWithProgress(2, 0);
    const { service, sessionsRepo, goalId } = setup(aggregate);

    const foreign = await rejection(
      service.startSession({
        todayGoal: 'Lab',
        sourceId: childId('22222222-3333-4444-8555-666666666666'),
      }),
    );
    const removed = await rejection(
      service.startSession({ todayGoal: 'Lab', sourceId: childId(goalId) }),
    );
    for (const error of [foreign, removed]) {
      expect(error.status).toBe(400);
      expect(error.fields).toEqual({ sourceId: MESSAGES.sourceNotInGoal });
    }
    expect(sessionsRepo.all()).toHaveLength(0);
  });

  it('a goal from an interest is not ready: starting answers 409 GOAL_NOT_READY (BR6.6)', async () => {
    const { service } = setup(buildGoalFromInterest());
    const error = await rejection(service.startSession({ todayGoal: 'Estudiar' }));
    expect(error).toMatchObject({ status: 409, code: 'GOAL_NOT_READY' });
  });

  it('closing marks the existing milestones and drops removed ones (BR8.2, NFR2.9)', async () => {
    const aggregate = buildGoalWithProgress(4, 1);
    const { service, goals, goalId } = setup(aggregate);
    const session = await start(service);
    const pending = aggregate.milestones[1]!.milestoneId;

    const response = await service.closeSession(
      session.sessionId,
      closeBody([pending, pending, childId(goalId)]),
    );

    expect((response.body as StudySession).completedMilestoneIds).toEqual([pending]);
    const stored = goals.goals.get(goalId)!;
    expect(stored.milestones.filter((m) => m.completed)).toHaveLength(2);
  });

  it('a milestone of another goal fails the whole close with 400 and saves nothing (BR8.2)', async () => {
    const aggregate = buildGoalWithProgress(2, 0);
    const { service, goals, goalId } = setup(aggregate);
    const session = await start(service);
    const foreign = childId('33333333-4444-4555-8666-777777777777');

    const error = await rejection(
      service.closeSession(
        session.sessionId,
        closeBody([aggregate.milestones[0]!.milestoneId, foreign]),
      ),
    );
    expect(error.fields).toEqual({ completedMilestoneIds: MESSAGES.milestoneNotInGoal });
    expect((await service.getActiveSession()).body).toMatchObject({ status: 'active' });
    expect(goals.goals.get(goalId)!.milestones.every((m) => !m.completed)).toBe(true);
  });

  it('a milestone removed between the read and the close is dropped on one retry; without ids the goal is not read', async () => {
    const aggregate = buildGoalWithProgress(3, 0);
    const { service, goals, goalId } = setup(aggregate);
    const [first, second] = aggregate.milestones;
    const session = await start(service);
    const readSpy = vi.spyOn(goals, 'getActiveGoal');

    // The first read still sees `second`; it is removed before the transaction runs.
    readSpy.mockImplementationOnce(async () => {
      const snapshot = structuredClone(goals.goals.get(goalId)!);
      goals.goals.get(goalId)!.milestones = goals.goals
        .get(goalId)!
        .milestones.filter((m) => m.milestoneId !== second!.milestoneId);
      return snapshot;
    });
    const response = await service.closeSession(
      session.sessionId,
      closeBody([first!.milestoneId, second!.milestoneId]),
    );
    expect((response.body as StudySession).completedMilestoneIds).toEqual([first!.milestoneId]);
    expect(readSpy).toHaveBeenCalledTimes(2);

    const other = setup(buildGoalWithProgress(2, 0));
    const otherSession = await start(other.service);
    const otherSpy = vi.spyOn(other.goals, 'getActiveGoal');
    await other.service.closeSession(otherSession.sessionId, closeBody([]));
    expect(otherSpy).not.toHaveBeenCalled();
  });
});
