import { afterAll, describe, expect, inject, it, vi } from 'vitest';
import { ScanCommand } from '@aws-sdk/lib-dynamodb';
import { createDb, ConditionFailedError } from '../../src/repo/db';
import { createGoalsRepo } from '../../src/repo/goalsRepo';
import { buildGoal } from '../fixtures';
import { createDocClientFor, createTestTable, deleteTestTable } from './table';

const endpoint = inject('dynamoEndpoint');
const tables: string[] = [];

/** Every test works on its own table, so tests never depend on each other. */
async function freshRepo() {
  const tableName = await createTestTable(endpoint);
  tables.push(tableName);
  const db = createDb({ tableName, client: createDocClientFor(endpoint) });
  return { db, repo: createGoalsRepo(db) };
}

afterAll(async () => {
  await Promise.all(tables.map((table) => deleteTestTable(endpoint, table)));
});

describe('goalsRepo against DynamoDB Local', () => {
  it('returns nothing when there is no active goal', async () => {
    const { repo } = await freshRepo();
    await expect(repo.getActiveGoal()).resolves.toBeNull();
  });

  it('creates the goal and reads it back as the active goal with its milestones in order', async () => {
    const { repo } = await freshRepo();
    const aggregate = buildGoal();
    await repo.createGoal(aggregate);

    const active = await repo.getActiveGoal();
    expect(active?.goal).toEqual(aggregate.goal);
    expect(active?.milestones).toEqual(aggregate.milestones);
    expect(active?.sources).toEqual([]);
  });

  it('rejects a second active goal with a conflict and keeps the first one (BR2.4)', async () => {
    const { repo } = await freshRepo();
    const first = buildGoal();
    await repo.createGoal(first);

    const error = await repo.createGoal(buildGoal({ name: 'Otra meta' })).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConditionFailedError);
    expect((error as ConditionFailedError).reason).toBe('ACTIVE_GOAL_EXISTS');
    expect((await repo.getActiveGoal())?.goal.goalId).toBe(first.goal.goalId);
  });

  it('reads by key and never scans the table', async () => {
    const { db, repo } = await freshRepo();
    await repo.createGoal(buildGoal());
    const sendSpy = vi.spyOn(db.client, 'send');

    await repo.getActiveGoal();

    const commands = sendSpy.mock.calls.map(([command]) => command.constructor.name);
    expect(commands).toEqual(['GetCommand', 'QueryCommand']);
    expect(sendSpy.mock.calls.some(([command]) => command instanceof ScanCommand)).toBe(false);
  });
});
