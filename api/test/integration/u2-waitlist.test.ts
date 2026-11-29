// Waitlist against DynamoDB Local: interests with their counter (NFR3.5) and lists that show a
// write right after it (NFR3.6, strong reads by prefix).
import { afterAll, describe, expect, inject, it } from 'vitest';
import { GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { createDb, ConditionFailedError, type Db } from '../../src/repo/db';
import { createGoalsRepo } from '../../src/repo/goalsRepo';
import { ItemType, USER_PK, WAITLIST_COUNT_SK } from '../../src/domain/keys';
import { createUlidFactory } from '../../src/domain/ids';
import { FIXED_NOW, buildGoal, buildInterest } from '../fixtures';
import { createDocClientFor, createTestTable, deleteTestTable } from './table';

const endpoint = inject('dynamoEndpoint');
const tables: string[] = [];

async function freshRepo() {
  const tableName = await createTestTable(endpoint);
  tables.push(tableName);
  const db = createDb({ tableName, client: createDocClientFor(endpoint) });
  return { db, repo: createGoalsRepo(db) };
}

async function count(db: Db): Promise<unknown> {
  const result = await db.client.send(
    new GetCommand({
      TableName: db.tableName,
      Key: { PK: USER_PK, SK: WAITLIST_COUNT_SK },
      ConsistentRead: true,
    }),
  );
  return result.Item?.count;
}

afterAll(async () => {
  await Promise.all(tables.map((table) => deleteTestTable(endpoint, table)));
});

describe('U2 waitlist against DynamoDB Local', () => {
  it('adds interests at the end, in creation order (BR6.2, BR6.3)', async () => {
    const { db, repo } = await freshRepo();
    const next = createUlidFactory();
    const titles = ['Aprender Rust', 'Go concurrente', 'Terraform avanzado'];
    for (const title of titles) {
      await repo.addInterest({ ...buildInterest(title), interestId: next() });
    }

    expect((await repo.listWaitlist()).map((interest) => interest.title)).toEqual(titles);
    expect(await count(db)).toBe(3);
  });

  it('removes an interest; removing it again answers ITEM_NOT_FOUND', async () => {
    const { db, repo } = await freshRepo();
    const interest = buildInterest('Aprender Rust');
    await repo.addInterest(interest);
    await expect(repo.getInterest(interest.interestId)).resolves.toEqual(interest);

    await repo.removeInterest(interest.interestId);
    expect(await repo.listWaitlist()).toEqual([]);
    expect(await count(db)).toBe(0);
    const again = await repo.removeInterest(interest.interestId).catch((e: unknown) => e);
    expect((again as ConditionFailedError).reason).toBe('ITEM_NOT_FOUND');
    await expect(repo.getInterest(interest.interestId)).resolves.toBeNull();
  });

  it('accepts the 200th interest and refuses the 201st (NFR3.5)', async () => {
    const { db, repo } = await freshRepo();
    // 199 interests already counted: seeding the counter keeps the test fast.
    await db.client.send(
      new PutCommand({
        TableName: db.tableName,
        Item: { PK: USER_PK, SK: WAITLIST_COUNT_SK, type: ItemType.WaitlistCount, count: 199 },
      }),
    );
    await repo.addInterest(buildInterest('El 200'));
    const refused = await repo.addInterest(buildInterest('El 201')).catch((e: unknown) => e);

    expect(refused).toBeInstanceOf(ConditionFailedError);
    expect((refused as ConditionFailedError).reason).toBe('LIMIT_REACHED');
    expect(await count(db)).toBe(200);
    expect((await repo.listWaitlist()).map((interest) => interest.title)).toEqual(['El 200']);
  });

  it('every list shows a write immediately after it (NFR3.6)', async () => {
    const { repo } = await freshRepo();
    const interest = buildInterest('Aprender Rust');
    await repo.addInterest(interest);
    expect(await repo.listWaitlist()).toHaveLength(1);

    const active = buildGoal();
    await repo.createGoal(active);
    const now = new Date(FIXED_NOW + 1000).toISOString();
    await repo.activateInterest({
      interest,
      goal: { ...buildGoal().goal, name: interest.title, doneDefinition: null, deadline: null },
      current: await repo.getActiveGoal(),
      now,
    });

    expect(await repo.listWaitlist()).toEqual([]);
    expect((await repo.listWaitingGoals()).map((goal) => goal.goalId)).toEqual([
      active.goal.goalId,
    ]);
    expect((await repo.getActiveGoal())?.goal.name).toBe('Aprender Rust');
  });
});
