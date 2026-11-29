// U2 goal writes against DynamoDB Local: each operation is one transaction with the conditions
// of reliability-design.md, and a failed condition changes nothing.
import { afterAll, describe, expect, inject, it } from 'vitest';
import { DeleteCommand, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { createDb, ConditionFailedError, type Db } from '../../src/repo/db';
import { createGoalsRepo, type GoalsRepo } from '../../src/repo/goalsRepo';
import { ACTIVE_GOAL_SK, ACTIVE_SESSION_SK, ItemType, USER_PK } from '../../src/domain/keys';
import { childId } from '../../src/domain/ids';
import type { ActiveGoalAggregate, Milestone } from '../../src/domain/entities';
import {
  FIXED_NOW,
  buildGoal,
  buildGoalFromInterest,
  buildGoalWithProgress,
  buildInterest,
  buildSource,
} from '../fixtures';
import { createDocClientFor, createTestTable, deleteTestTable } from './table';

const endpoint = inject('dynamoEndpoint');
const tables: string[] = [];
const LATER = new Date(FIXED_NOW + 60_000).toISOString();

async function freshRepo() {
  const tableName = await createTestTable(endpoint);
  tables.push(tableName);
  const db = createDb({ tableName, client: createDocClientFor(endpoint) });
  return { db, repo: createGoalsRepo(db) };
}

async function reason(promise: Promise<unknown>): Promise<string> {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ConditionFailedError);
  return (error as ConditionFailedError).reason;
}

async function rawItem(db: Db, sk: string) {
  const result = await db.client.send(
    new GetCommand({ TableName: db.tableName, Key: { PK: USER_PK, SK: sk }, ConsistentRead: true }),
  );
  return result.Item;
}

async function putActiveSession(db: Db) {
  await db.client.send(
    new PutCommand({
      TableName: db.tableName,
      Item: { PK: USER_PK, SK: ACTIVE_SESSION_SK, type: ItemType.ActiveSession, sessionId: 's' },
    }),
  );
}

function newMilestone(goalId: string, title: string, position: number): Milestone {
  return { milestoneId: childId(goalId), goalId, title, position, completed: false };
}

async function readGoal(repo: GoalsRepo, goalId: string) {
  const goal = await repo.getGoal(goalId);
  if (!goal) throw new Error(`goal ${goalId} not found`);
  return goal;
}

/** Creates `next` as the active goal, moving the current active goal (if any) to waiting. */
async function createReplacing(repo: GoalsRepo, next: ActiveGoalAggregate) {
  await repo.createGoal(next, undefined, await repo.getActiveGoal(), LATER);
}

afterAll(async () => {
  await Promise.all(tables.map((table) => deleteTestTable(endpoint, table)));
});

describe('U2 goalsRepo against DynamoDB Local', () => {
  it('edits the active goal and its milestones: rename, mark and unmark (BR5.1, BR5.3)', async () => {
    const { repo } = await freshRepo();
    const aggregate = buildGoal();
    const goalId = aggregate.goal.goalId;
    const [first] = aggregate.milestones;
    await repo.createGoal(aggregate);

    await repo.updateGoal(goalId, { name: 'CKA 2027', deadline: '2027-06-30' });
    await repo.updateMilestone(goalId, first!.milestoneId, { title: 'Services y DNS' }, LATER);
    await repo.updateMilestone(goalId, first!.milestoneId, { completed: true }, LATER);
    let stored = await readGoal(repo, goalId);
    expect(stored.goal).toMatchObject({ name: 'CKA 2027', deadline: '2027-06-30' });
    expect(stored.milestones[0]).toMatchObject({
      title: 'Services y DNS',
      completed: true,
      completedAt: LATER,
    });

    await repo.updateMilestone(goalId, first!.milestoneId, { completed: false }, LATER);
    stored = await readGoal(repo, goalId);
    expect(stored.milestones[0]?.completed).toBe(false);
    expect(stored.milestones[0]?.completedAt).toBeUndefined();
    expect(stored.counters).toEqual({ milestoneCount: 4, sourceCount: 0 });

    const missing = repo.updateMilestone(goalId, childId(goalId), { completed: true }, LATER);
    expect(await reason(missing)).toBe('ITEM_NOT_FOUND');
  });

  it('removes a milestone but never the last one (BR5.2)', async () => {
    const { repo } = await freshRepo();
    const aggregate = buildGoalWithProgress(2, 1);
    const goalId = aggregate.goal.goalId;
    await repo.createGoal(aggregate);

    await repo.removeMilestone(goalId, aggregate.milestones[0]!.milestoneId);
    const last = aggregate.milestones[1]!.milestoneId;
    expect(await reason(repo.removeMilestone(goalId, last))).toBe('LAST_MILESTONE');

    const stored = await readGoal(repo, goalId);
    expect(stored.milestones.map((m) => m.milestoneId)).toEqual([last]);
    expect(stored.counters.milestoneCount).toBe(1);
  });

  it('caps a goal at 40 milestones and 40 sources (NFR3.5)', async () => {
    const { repo } = await freshRepo();
    const aggregate = buildGoalWithProgress(40, 0);
    const goalId = aggregate.goal.goalId;
    await repo.createGoal(aggregate);

    expect(await reason(repo.addMilestone(newMilestone(goalId, 'Uno más', 40)))).toBe(
      'LIMIT_REACHED',
    );
    for (let index = 0; index < 40; index += 1) {
      await repo.addSource(buildSource(goalId, `Fuente ${index + 1}`));
    }
    expect(await reason(repo.addSource(buildSource(goalId, 'Fuente 41')))).toBe('LIMIT_REACHED');

    const stored = await readGoal(repo, goalId);
    expect(stored.milestones).toHaveLength(40);
    expect(stored.sources).toHaveLength(40);
    expect(stored.counters).toEqual({ milestoneCount: 40, sourceCount: 40 });
    await repo.removeSource(goalId, stored.sources[0]!.sourceId);
    expect((await readGoal(repo, goalId)).counters.sourceCount).toBe(39);
  });

  it('finishing with pending milestones or without milestones changes nothing (BR5.6)', async () => {
    const { db, repo } = await freshRepo();
    const pending = buildGoalWithProgress(3, 2);
    await repo.createGoal(pending);
    const before = await readGoal(repo, pending.goal.goalId);
    expect(await reason(repo.finishGoal(before, LATER))).toBe('MILESTONES_PENDING');
    expect((await readGoal(repo, pending.goal.goalId)).goal.status).toBe('active');
    expect((await rawItem(db, ACTIVE_GOAL_SK))?.goalId).toBe(pending.goal.goalId);

    const empty = await freshRepo();
    const noMilestones = buildGoalFromInterest('Rust');
    await empty.repo.createGoal(noMilestones);
    const storedEmpty = await readGoal(empty.repo, noMilestones.goal.goalId);
    expect(await reason(empty.repo.finishGoal(storedEmpty, LATER))).toBe('GOAL_NOT_EDITABLE');
    expect(await empty.repo.listFinishedGoals()).toEqual([]);
  });

  it('finishes only without an active session; a finished goal accepts no change (NFR2.10, NFR1.17)', async () => {
    const { db, repo } = await freshRepo();
    const aggregate = buildGoalWithProgress(2, 2);
    const goalId = aggregate.goal.goalId;
    await repo.createGoal(aggregate);
    await putActiveSession(db);
    const read = await readGoal(repo, goalId);
    expect(await reason(repo.finishGoal(read, LATER))).toBe('ACTIVE_SESSION');

    // The session ends; now the goal can be finished.
    await db.client.send(
      new DeleteCommand({ TableName: db.tableName, Key: { PK: USER_PK, SK: ACTIVE_SESSION_SK } }),
    );
    await repo.finishGoal(read, LATER);

    expect(await repo.getActiveGoal()).toBeNull();
    expect((await readGoal(repo, goalId)).goal).toMatchObject({
      status: 'finished',
      finishedAt: LATER,
    });
    expect(await repo.listFinishedGoals()).toEqual([
      { goalId, name: aggregate.goal.name, finishedAt: LATER },
    ]);
    expect(await reason(repo.updateGoal(goalId, { name: 'Otra' }))).toBe('GOAL_NOT_EDITABLE');
    expect(await reason(repo.addMilestone(newMilestone(goalId, 'Más', 2)))).toBe(
      'GOAL_NOT_EDITABLE',
    );
  });

  it('activates an interest without an active goal and with one, which moves to waiting (BR6.4)', async () => {
    const { db, repo } = await freshRepo();
    const firstInterest = buildInterest('Aprender Rust');
    await repo.addInterest(firstInterest);
    const fromFirst = buildGoalFromInterest(firstInterest.title).goal;
    await repo.activateInterest({
      interest: firstInterest,
      goal: fromFirst,
      current: null,
      now: LATER,
    });
    expect((await repo.getActiveGoal())?.goal).toEqual(fromFirst);
    expect(await repo.listWaitlist()).toEqual([]);

    const secondInterest = buildInterest('Go concurrente');
    await repo.addInterest(secondInterest);
    const fromSecond = buildGoalFromInterest(secondInterest.title).goal;
    await repo.activateInterest({
      interest: secondInterest,
      goal: fromSecond,
      current: await repo.getActiveGoal(),
      now: LATER,
    });
    expect((await rawItem(db, ACTIVE_GOAL_SK))?.goalId).toBe(fromSecond.goalId);
    expect((await readGoal(repo, fromFirst.goalId)).goal).toMatchObject({
      status: 'waiting',
      waitingSince: LATER,
    });
    expect(await repo.listWaitingGoals()).toEqual([
      {
        goalId: fromFirst.goalId,
        name: 'Aprender Rust',
        waitingSince: LATER,
        progress: { completed: 0, total: 0, percent: 0 },
      },
    ]);
    expect((await rawItem(db, 'WAITLIST_COUNT'))?.count).toBe(0);
  });

  it('switching goals with an active session changes nothing (BR6.7)', async () => {
    const { db, repo } = await freshRepo();
    const current = buildGoal();
    await repo.createGoal(current);
    await putActiveSession(db);

    const next = buildGoal({ name: 'Otra meta' });
    expect(await reason(createReplacing(repo, next))).toBe('ACTIVE_SESSION');
    expect((await rawItem(db, ACTIVE_GOAL_SK))?.goalId).toBe(current.goal.goalId);
    expect(await repo.getGoal(next.goal.goalId)).toBeNull();
    expect(await repo.listWaitingGoals()).toEqual([]);
  });

  it('a waiting goal keeps milestones, their states, sources and progress round trip (NFR2.8)', async () => {
    const { repo } = await freshRepo();
    const original = buildGoalWithProgress(5, 2);
    const goalId = original.goal.goalId;
    await repo.createGoal(original);
    await repo.addSource(buildSource(goalId, 'Libro de Kubernetes'));
    const before = await readGoal(repo, goalId);

    await createReplacing(repo, buildGoal({ name: 'Otra meta' }));
    const waiting = await readGoal(repo, goalId);
    expect(waiting.goal.status).toBe('waiting');
    expect(waiting.milestones).toEqual(before.milestones);
    expect(waiting.sources).toEqual(before.sources);
    expect((await repo.listWaitingGoals())[0]?.progress).toEqual({
      completed: 2,
      total: 5,
      percent: 40,
    });
    expect(await reason(repo.updateGoal(goalId, { name: 'x' }))).toBe('GOAL_NOT_EDITABLE');

    await repo.activateWaitingGoal({
      target: waiting,
      current: await repo.getActiveGoal(),
      now: LATER,
    });
    const back = await readGoal(repo, goalId);
    expect(back.goal.status).toBe('active');
    expect(back.goal.waitingSince).toBeUndefined();
    expect(back.milestones).toEqual(before.milestones);
    expect(back.sources).toEqual(before.sources);
    expect(back.counters).toEqual(before.counters);
    expect((await repo.listWaitingGoals()).map((goal) => goal.name)).toEqual(['Otra meta']);
  });

  it('the progress copy cannot go stale: a milestone marked after the read aborts the switch', async () => {
    const { repo } = await freshRepo();
    const current = buildGoalWithProgress(4, 1);
    await repo.createGoal(current);
    const staleRead = await readGoal(repo, current.goal.goalId);

    // The milestone is marked between the read and the switch.
    await repo.updateMilestone(
      current.goal.goalId,
      current.milestones[1]!.milestoneId,
      { completed: true },
      LATER,
    );
    const next = buildGoal({ name: 'Otra meta' });
    const stale = repo.createGoal(next, undefined, staleRead, LATER);
    expect(await reason(stale)).toBe('SNAPSHOT_STALE');
    expect(await repo.getGoal(next.goal.goalId)).toBeNull();

    await createReplacing(repo, next);
    expect((await repo.listWaitingGoals())[0]?.progress).toEqual({
      completed: 2,
      total: 4,
      percent: 50,
    });
  });

  it('activating a goal that is not waiting answers GOAL_NOT_EDITABLE and keeps the pointer', async () => {
    const { db, repo } = await freshRepo();
    const active = buildGoal();
    await repo.createGoal(active);
    const read = await readGoal(repo, active.goal.goalId);

    const sameGoal = repo.activateWaitingGoal({ target: read, current: null, now: LATER });
    expect(await reason(sameGoal)).toBe('GOAL_NOT_EDITABLE');
    expect((await rawItem(db, ACTIVE_GOAL_SK))?.goalId).toBe(active.goal.goalId);
  });
});
