// U2 changes to sessions against DynamoDB Local: milestones marked in the close transaction
// (BR8.2, NFR2.9) and the start condition that races with a goal change (NFR2.10).
import { afterAll, describe, expect, inject, it, vi } from 'vitest';
import { ScanCommand } from '@aws-sdk/lib-dynamodb';
import { createDb } from '../../src/repo/db';
import { createGoalsRepo } from '../../src/repo/goalsRepo';
import { createSessionsRepo } from '../../src/repo/sessionsRepo';
import { childId } from '../../src/domain/ids';
import { createGoalsService } from '../../src/services/goalsService';
import { createSessionsService } from '../../src/services/sessionsService';
import { AppError } from '../../src/http/errors';
import type { StudySession } from '../../src/domain/entities';
import { FIXED_NOW, buildGoalWithProgress } from '../fixtures';
import { createDocClientFor, createTestTable, deleteTestTable } from './table';

const endpoint = inject('dynamoEndpoint');
const tables: string[] = [];

async function setup() {
  const tableName = await createTestTable(endpoint);
  tables.push(tableName);
  const db = createDb({ tableName, client: createDocClientFor(endpoint) });
  const goalsRepo = createGoalsRepo(db);
  const clock = { now: () => FIXED_NOW };
  let counter = 0;
  const newId = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;
  const sessions = createSessionsService({
    sessionsRepo: createSessionsRepo(db),
    goals: goalsRepo,
    clock,
    newId,
  });
  const goals = createGoalsService({ goalsRepo, clock, newId });
  return { db, goalsRepo, sessions, goals };
}

const closeBody = (completedMilestoneIds: string[]) => ({
  closingNote: 'Terminé el lab de Ingress',
  goalMet: true,
  closedLocalDay: '2026-11-27',
  completedMilestoneIds,
});

afterAll(async () => {
  await Promise.all(tables.map((table) => deleteTestTable(endpoint, table)));
});

describe('U2 sessions against DynamoDB Local', () => {
  it('the close marks milestones, keeps an earlier completedAt and ignores removed ones', async () => {
    const { goalsRepo, sessions } = await setup();
    const aggregate = buildGoalWithProgress(4, 1);
    const goalId = aggregate.goal.goalId;
    await goalsRepo.createGoal(aggregate);
    const [done, pending] = aggregate.milestones;
    const started = (await sessions.startSession({ todayGoal: 'Ingress' })).body as StudySession;

    const removed = childId(goalId);
    const response = await sessions.closeSession(
      started.sessionId,
      closeBody([pending!.milestoneId, done!.milestoneId, removed]),
    );

    expect(response.status).toBe(200);
    const body = response.body as StudySession;
    expect(body.completedMilestoneIds.sort()).toEqual(
      [pending!.milestoneId, done!.milestoneId].sort(),
    );
    const after = await goalsRepo.getGoal(goalId);
    expect(after?.milestones.filter((m) => m.completed)).toHaveLength(2);
    expect(after?.milestones[0]?.completedAt).toBe(done!.completedAt);
    expect(after?.milestones[1]?.completedAt).toBe(body.closedAt);
    expect(after?.counters.milestoneCount).toBe(4);
  });

  it('a milestone of another goal answers 400 and nothing is saved (BR8.2, NFR1.15)', async () => {
    const { goalsRepo, sessions } = await setup();
    const aggregate = buildGoalWithProgress(2, 0);
    await goalsRepo.createGoal(aggregate);
    const started = (await sessions.startSession({ todayGoal: 'Ingress' })).body as StudySession;

    const foreign = childId('11111111-2222-4333-8444-555555555555');
    const error = await sessions
      .closeSession(started.sessionId, closeBody([aggregate.milestones[0]!.milestoneId, foreign]))
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).status).toBe(400);
    expect(Object.keys((error as AppError).fields ?? {})).toEqual(['completedMilestoneIds']);
    expect((await sessions.getActiveSession()).body).toMatchObject({ status: 'active' });
    const after = await goalsRepo.getGoal(aggregate.goal.goalId);
    expect(after?.milestones.every((m) => !m.completed)).toBe(true);
  });

  it('starting a session while the goal changes leaves exactly one winner (NFR2.10)', async () => {
    const { goalsRepo, sessions, goals } = await setup();
    await goalsRepo.createGoal(buildGoalWithProgress(2, 0));
    const replacement = {
      name: 'Otra meta',
      doneDefinition: 'Terminarla',
      deadline: '2027-06-30',
      milestones: ['Uno'],
      confirmReplace: true,
    };

    const [start, change] = await Promise.allSettled([
      sessions.startSession({ todayGoal: 'Estudiar' }),
      goals.createGoal(replacement),
    ]);

    const winners = [start, change].filter((result) => result.status === 'fulfilled');
    expect(winners).toHaveLength(1);
    const loser = [start, change].find((result) => result.status === 'rejected');
    expect((loser as PromiseRejectedResult).reason).toBeInstanceOf(Error);
    const active = await goalsRepo.getActiveGoal();
    const session = await sessions.getActiveSession().catch(() => null);
    if (start.status === 'fulfilled') {
      expect(active?.goal.name).not.toBe('Otra meta');
      expect(session?.body).toMatchObject({ goalId: active?.goal.goalId });
    } else {
      expect(active?.goal.name).toBe('Otra meta');
      expect(session).toBeNull();
    }
  });

  it('start and close with milestones read by key and never scan the table (NFR5.7)', async () => {
    const { db, goalsRepo, sessions } = await setup();
    const aggregate = buildGoalWithProgress(3, 0);
    await goalsRepo.createGoal(aggregate);
    const sendSpy = vi.spyOn(db.client, 'send');

    const started = (await sessions.startSession({ todayGoal: 'Ingress' })).body as StudySession;
    await sessions.closeSession(
      started.sessionId,
      closeBody([aggregate.milestones[2]!.milestoneId]),
    );

    expect(sendSpy.mock.calls.length).toBeGreaterThan(0);
    expect(sendSpy.mock.calls.some(([command]) => command instanceof ScanCommand)).toBe(false);
    sendSpy.mockRestore();
  });
});
