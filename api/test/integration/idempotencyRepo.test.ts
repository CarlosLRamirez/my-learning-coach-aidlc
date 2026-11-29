import { afterAll, describe, expect, inject, it } from 'vitest';
import { createDb, ConditionFailedError } from '../../src/repo/db';
import { createIdempotencyRepo, IDEMPOTENCY_TTL_SECONDS } from '../../src/repo/idempotencyRepo';
import { createSessionsRepo } from '../../src/repo/sessionsRepo';
import { createGoalsRepo } from '../../src/repo/goalsRepo';
import { FIXED_NOW, buildActiveSession, buildIdempotencyKey, seedSessionGoal } from '../fixtures';
import { createDocClientFor, createTestTable, deleteTestTable } from './table';

const endpoint = inject('dynamoEndpoint');
const tables: string[] = [];

async function freshRepos() {
  const tableName = await createTestTable(endpoint);
  tables.push(tableName);
  const db = createDb({ tableName, client: createDocClientFor(endpoint) });
  await seedSessionGoal(createGoalsRepo(db));
  return { idempotency: createIdempotencyRepo(db), sessions: createSessionsRepo(db) };
}

function record(key: string, bodyHash: string) {
  return {
    key,
    route: 'PATCH /api/sessions/{id}',
    bodyHash,
    response: { status: 200, body: { saved: bodyHash } },
  };
}

afterAll(async () => {
  await Promise.all(tables.map((table) => deleteTestTable(endpoint, table)));
});

describe('idempotencyRepo against DynamoDB Local', () => {
  it('with the same key, the second write is rejected inside its transaction and changes nothing', async () => {
    const { idempotency, sessions } = await freshRepos();
    const { sessionSk } = await sessions.createSession(buildActiveSession());
    const key = buildIdempotencyKey();

    await sessions.updateNotes(
      sessionSk,
      { notes: 'A', clientUpdatedAt: '2026-11-27T15:01:00.000Z' },
      () => idempotency.buildPut(record(key, 'first'), FIXED_NOW),
    );
    const error = await sessions
      .updateNotes(sessionSk, { notes: 'B', clientUpdatedAt: '2026-11-27T15:02:00.000Z' }, () =>
        idempotency.buildPut(record(key, 'second'), FIXED_NOW + 1000),
      )
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ConditionFailedError);
    expect((error as ConditionFailedError).reason).toBe('IDEMPOTENCY_KEY_IN_USE');
    expect((await sessions.getActiveSession())?.session.notes).toBe('A');
    const stored = await idempotency.get(key, FIXED_NOW + 2000);
    expect(stored).toMatchObject({ key, bodyHash: 'first', response: { status: 200 } });
    expect(stored?.expiresAt).toBe(Math.floor(FIXED_NOW / 1000) + IDEMPOTENCY_TTL_SECONDS);
  });

  it('treats an expired key as new, even before the table deletes it', async () => {
    const { idempotency, sessions } = await freshRepos();
    const { sessionSk } = await sessions.createSession(buildActiveSession());
    const key = buildIdempotencyKey();
    await sessions.updateNotes(
      sessionSk,
      { notes: 'vieja', clientUpdatedAt: '2026-11-27T15:01:00.000Z' },
      () => idempotency.buildPut(record(key, 'old'), FIXED_NOW),
    );
    const afterExpiry = FIXED_NOW + (IDEMPOTENCY_TTL_SECONDS + 1) * 1000;

    await expect(idempotency.get(key, afterExpiry)).resolves.toBeNull();

    await sessions.updateNotes(
      sessionSk,
      { notes: 'nueva', clientUpdatedAt: new Date(afterExpiry).toISOString() },
      () => idempotency.buildPut(record(key, 'new'), afterExpiry),
    );
    await expect(idempotency.get(key, afterExpiry)).resolves.toMatchObject({ bodyHash: 'new' });
    expect((await sessions.getActiveSession())?.session.notes).toBe('nueva');
  });
});
