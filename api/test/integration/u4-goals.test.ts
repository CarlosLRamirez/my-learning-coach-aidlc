// U4 goals against DynamoDB Local (BR15.3, Q3 B, NFR1.25): a finished goal is read by id with
// every milestone and source, and a goal that does not exist answers 404.
import { afterAll, describe, expect, inject, it } from 'vitest';
import type { GoalView } from '../../src/domain/entities';
import { createDb } from '../../src/repo/db';
import { createGoalsRepo } from '../../src/repo/goalsRepo';
import { createGoalsService } from '../../src/services/goalsService';
import { AppError } from '../../src/http/errors';
import { FIXED_NOW, buildGoalWithProgress, buildSource } from '../fixtures';
import { createDocClientFor, createTestTable, deleteTestTable } from './table';

const endpoint = inject('dynamoEndpoint');
const tables: string[] = [];

afterAll(async () => {
  await Promise.all(tables.map((table) => deleteTestTable(endpoint, table)));
});

async function setup() {
  const tableName = await createTestTable(endpoint);
  tables.push(tableName);
  const db = createDb({ tableName, client: createDocClientFor(endpoint) });
  const goalsRepo = createGoalsRepo(db);
  let counter = 0;
  const goals = createGoalsService({
    goalsRepo,
    clock: { now: () => FIXED_NOW },
    newId: () => `goal-${++counter}`,
  });
  return { goalsRepo, goals };
}

describe('U4 GET /api/goals/{goalId} against DynamoDB Local', () => {
  it('a finished goal comes with all its milestones and sources, and only its own items', async () => {
    const { goalsRepo, goals } = await setup();
    const finished = buildGoalWithProgress(3, 3, { goalId: 'abc', name: 'Certificación AWS' });
    await goalsRepo.createGoal(finished);
    await goalsRepo.addSource(buildSource('abc', 'Curso de Adrian Cantrill'));
    const stored = await goalsRepo.getGoal('abc');
    await goalsRepo.finishGoal(stored!, new Date(FIXED_NOW).toISOString());
    // Another goal whose id starts with the same characters must never leak into the answer.
    await goalsRepo.createGoal(buildGoalWithProgress(2, 0, { goalId: 'abcd', name: 'Otra meta' }));

    const response = await goals.getGoal('abc');
    const view = response.body as GoalView;
    expect(response.status).toBe(200);
    expect(view).toMatchObject({
      goalId: 'abc',
      name: 'Certificación AWS',
      status: 'finished',
      progress: { completed: 3, total: 3, percent: 100 },
      finishedAt: new Date(FIXED_NOW).toISOString(),
    });
    expect(view.milestones.map((m) => [m.title, m.completed])).toEqual([
      ['Hito 1', true],
      ['Hito 2', true],
      ['Hito 3', true],
    ]);
    expect(view.sources.map((s) => s.name)).toEqual(['Curso de Adrian Cantrill']);
  });

  it('a goal that does not exist answers 404 GOAL_NOT_FOUND; a malformed id answers 400', async () => {
    const { goals } = await setup();
    const missing = await goals.getGoal('no-existe').catch((error: unknown) => error);
    expect(missing).toBeInstanceOf(AppError);
    expect(missing).toMatchObject({ status: 404, code: 'GOAL_NOT_FOUND' });

    const malformed = await goals.getGoal('../x').catch((error: unknown) => error);
    expect(malformed).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
  });
});
