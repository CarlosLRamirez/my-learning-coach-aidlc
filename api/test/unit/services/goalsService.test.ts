import { describe, expect, it } from 'vitest';
import { createGoalsService, toGoalView } from '../../../src/services/goalsService';
import { AppError } from '../../../src/http/errors';
import { InfrastructureError } from '../../../src/repo/db';
import { buildGoal } from '../../fixtures';
import { fakeClock, fakeGoalsRepo, sequentialIds } from './fakes';

const MILESTONE_OF_ID_1 = /^id-1-[0-9A-HJKMNP-TV-Z]{26}$/;

const validBody = {
  name: 'Certificación CKA',
  doneDefinition: 'Aprobar el examen',
  deadline: '2027-03-31',
  milestones: ['Lab de Services', 'Lab de Ingress', '  '],
};

function setup(initial = fakeGoalsRepo()) {
  const service = createGoalsService({
    goalsRepo: initial,
    clock: fakeClock(),
    newId: sequentialIds(),
  });
  return { service, repo: initial };
}

async function rejection(promise: Promise<unknown>): Promise<AppError> {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(AppError);
  return error as AppError;
}

describe('goalsService', () => {
  it('creates a valid goal as active and returns it with 201', async () => {
    const { service, repo } = setup();
    const response = await service.createGoal(validBody);

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      goalId: 'id-1',
      name: 'Certificación CKA',
      status: 'active',
      deadline: '2027-03-31',
      // Since U2 (NFR9.4) milestone ids are `<goalId>-<ULID>`.
      milestones: [
        {
          milestoneId: expect.stringMatching(MILESTONE_OF_ID_1),
          title: 'Lab de Services',
          completed: false,
        },
        {
          milestoneId: expect.stringMatching(MILESTONE_OF_ID_1),
          title: 'Lab de Ingress',
          completed: false,
        },
      ],
      sources: [],
    });
    expect((await repo.getActiveGoal())?.goal.goalId).toBe('id-1');
  });

  it('answers 400 with one entry per missing field and writes nothing (BR2.1)', async () => {
    const { service, repo } = setup();
    const error = await rejection(service.createGoal({ doneDefinition: 'x', milestones: [] }));
    expect(error.status).toBe(400);
    expect(Object.keys(error.fields ?? {}).sort()).toEqual(['deadline', 'milestones', 'name']);
    expect(await repo.getActiveGoal()).toBeNull();
  });

  it('answers 409 "Ya tienes una meta activa" when there is an active goal (BR2.4)', async () => {
    const { service } = setup(fakeGoalsRepo(buildGoal()));
    const error = await rejection(service.createGoal(validBody));
    expect(error.status).toBe(409);
    expect(error.message).toBe('Ya tienes una meta activa');
  });

  it('builds the progress "0 de N" when reading the active goal (BR2.3)', async () => {
    const aggregate = buildGoal();
    aggregate.milestones[0]!.completed = true;
    const { service } = setup(fakeGoalsRepo(aggregate));

    const response = await service.getActiveGoal();
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ progress: { completed: 1, total: 4, percent: 25 } });

    const missing = await rejection(setup().service.getActiveGoal());
    expect(missing.status).toBe(404);
  });

  it('sets readyToStudy only when the goal has a deadline and milestones', () => {
    const ready = buildGoal();
    expect(toGoalView(ready).readyToStudy).toBe(true);
    expect(toGoalView({ ...ready, milestones: [] }).readyToStudy).toBe(false);
    expect(toGoalView({ ...ready, goal: { ...ready.goal, deadline: '' } })).toMatchObject({
      deadline: null,
      readyToStudy: false,
    });
  });

  it('propagates a table failure instead of hiding it', async () => {
    const repo = fakeGoalsRepo();
    repo.createGoal = async () => {
      throw new InfrastructureError('DynamoDB request failed: ServiceUnavailable');
    };
    const { service } = setup(repo);
    await expect(service.createGoal(validBody)).rejects.toBeInstanceOf(InfrastructureError);
  });
});
