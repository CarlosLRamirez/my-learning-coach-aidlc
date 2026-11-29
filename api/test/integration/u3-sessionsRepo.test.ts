// U3 data access against DynamoDB Local: the PATCH algorithm of reliability-design.md (owner,
// revision, lastSaveKey replay, one retry then CONFLICT), the discard transaction (NFR2.17) and
// the source name (BR11.5).
import { afterAll, describe, expect, inject, it } from 'vitest';
import { GetCommand, PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { createDb, type Db } from '../../src/repo/db';
import {
  DELETED_SOURCE_NAME,
  SessionConflictError,
  createSessionsRepo,
  resolveSourceName,
  type AutosaveRequest,
  type SessionChanges,
} from '../../src/repo/sessionsRepo';
import { createGoalsRepo } from '../../src/repo/goalsRepo';
import { createIdempotencyRepo } from '../../src/repo/idempotencyRepo';
import {
  ACTIVE_SESSION_SK,
  ItemType,
  LAST_CLOSED_SK,
  USER_PK,
  sessionSk as buildSessionSk,
} from '../../src/domain/keys';
import {
  FIXED_NOW,
  SESSION_GOAL_ID,
  TAB_A,
  TAB_B,
  buildActiveSession,
  buildIdempotencyKey,
  buildOwnedSession,
  buildSource,
  seedSessionGoal,
} from '../fixtures';
import { createDocClientFor, createTestTable, deleteTestTable } from './table';

const endpoint = inject('dynamoEndpoint');
const tables: string[] = [];

async function freshRepo() {
  const tableName = await createTestTable(endpoint);
  tables.push(tableName);
  const db = createDb({ tableName, client: createDocClientFor(endpoint) });
  const goals = createGoalsRepo(db);
  await seedSessionGoal(goals);
  return { db, repo: createSessionsRepo(db), goals };
}

async function rawItem(db: Db, sk: string) {
  const result = await db.client.send(
    new GetCommand({ TableName: db.tableName, Key: { PK: USER_PK, SK: sk }, ConsistentRead: true }),
  );
  return result.Item;
}

/** A save of `tabId` at `baseRevision` with the full clock state of a running work phase. */
function save(
  sessionSk: string,
  tabId: string,
  baseRevision: number,
  changes: Partial<SessionChanges> = {},
  extra: Partial<AutosaveRequest> = {},
): AutosaveRequest {
  return {
    sessionSk,
    key: buildIdempotencyKey(),
    tabId,
    baseRevision,
    takeOver: false,
    changes: {
      notes: 'Ingress con TLS',
      workSecondsAccumulated: 600,
      clock: { phase: 'work', cycle: 1, remainingSeconds: 900 },
      paused: false,
      clientUpdatedAt: new Date(FIXED_NOW + 600_000).toISOString(),
      ...changes,
    },
    ...extra,
  };
}

async function rejection(promise: Promise<unknown>): Promise<SessionConflictError> {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(SessionConflictError);
  return error as SessionConflictError;
}

/**
 * A Db whose client writes the session (raising its revision) just before each of the next
 * `times` UpdateItem calls: the write lands between the repository's read and its write.
 */
function racingDb(db: Db, times: number): Db {
  let remaining = times;
  const client = {
    async send(command: unknown) {
      if (command instanceof UpdateCommand && remaining > 0) {
        remaining -= 1;
        await db.client.send(
          new UpdateCommand({
            TableName: db.tableName,
            Key: command.input.Key,
            UpdateExpression: 'SET revision = revision + :one',
            ExpressionAttributeValues: { ':one': 1 },
          }),
        );
      }
      return db.client.send(command as never);
    },
  };
  return { client: client as unknown as Db['client'], tableName: db.tableName };
}

afterAll(async () => {
  await Promise.all(tables.map((table) => deleteTestTable(endpoint, table)));
});

describe('U3 sessionsRepo against DynamoDB Local', () => {
  it('applies a save of the owner tab at the current revision, with 20,000 characters of notes (NFR2.13, NFR3.10)', async () => {
    const { db, repo } = await freshRepo();
    const { sessionSk } = await repo.createSession(buildOwnedSession(TAB_A, 0));
    const longNotes = '€'.repeat(20000); // 3 bytes each in UTF-8: 60 KB
    const request = save(sessionSk, TAB_A, 0, {
      notes: longNotes,
      paused: true,
      pauseReason: 'user',
    });

    const result = await repo.autosave(request);

    expect(result).toMatchObject({ notesKept: false, replayed: false });
    expect(result.session).toMatchObject({ revision: 1, ownerTabId: TAB_A, paused: true });
    const stored = await rawItem(db, sessionSk);
    expect(stored).toMatchObject({
      revision: 1,
      lastSaveKey: request.key,
      notes: longNotes,
      pomodoroPhase: 'work',
      phaseRemainingSeconds: 900,
      workSecondsAccumulated: 600,
      pauseReason: 'user',
    });
  });

  it('a repeated Idempotency-Key answers the current state and writes nothing (NFR2.16)', async () => {
    const { db, repo } = await freshRepo();
    const { sessionSk } = await repo.createSession(buildOwnedSession(TAB_A, 0));
    const request = save(sessionSk, TAB_A, 0);
    await repo.autosave(request);

    const again = await repo.autosave({
      ...request,
      changes: { ...request.changes, notes: 'otra' },
    });

    expect(again.replayed).toBe(true);
    expect(again.session.revision).toBe(1);
    expect(await rawItem(db, sessionSk)).toMatchObject({ revision: 1, notes: 'Ingress con TLS' });
  });

  it('a save of another tab gets SESSION_TAKEN with the stored owner and revision (BR10.4)', async () => {
    const { db, repo } = await freshRepo();
    const { sessionSk } = await repo.createSession(buildOwnedSession(TAB_A, 0));

    const error = await rejection(repo.autosave(save(sessionSk, TAB_B, 0)));

    expect(error.reason).toBe('SESSION_TAKEN');
    expect(error.session).toMatchObject({ ownerTabId: TAB_A, revision: 0 });
    expect(await rawItem(db, sessionSk)).toMatchObject({ revision: 0, notes: '' });
  });

  it('a save of the owner with an old revision gets REVISION_STALE (NFR2.13)', async () => {
    const { repo } = await freshRepo();
    const { sessionSk } = await repo.createSession(buildOwnedSession(TAB_A, 0));
    await repo.autosave(save(sessionSk, TAB_A, 0));

    const error = await rejection(repo.autosave(save(sessionSk, TAB_A, 0, { notes: 'tarde' })));

    expect(error.reason).toBe('REVISION_STALE');
    expect(error.session).toMatchObject({ ownerTabId: TAB_A, revision: 1 });
  });

  it('a save of a discarded session gets SESSION_NOT_ACTIVE, also as a take-over', async () => {
    const { repo } = await freshRepo();
    const { session, sessionSk } = await repo.createSession(buildOwnedSession(TAB_A, 0));
    await repo.discardSession({
      sessionSk,
      sessionId: session.sessionId,
      discardedAt: new Date(FIXED_NOW).toISOString(),
    });

    const plain = await rejection(repo.autosave(save(sessionSk, TAB_A, 0)));
    const takeOver = await rejection(
      repo.autosave(save(sessionSk, TAB_B, 0, {}, { takeOver: true })),
    );

    expect(plain.reason).toBe('SESSION_NOT_ACTIVE');
    expect(takeOver.reason).toBe('SESSION_NOT_ACTIVE');
    expect(plain.session?.status).toBe('discarded');
  });

  it('a take-over of a session stored before U3 applies the notes; one from an old revision keeps them (BR10.5, NFR9.5)', async () => {
    const { db, repo } = await freshRepo();
    const legacy = buildActiveSession();
    const { revision: _r, pomodoroPhase: _p, lastSaveKey: _k, ownerTabId: _o, ...old } = legacy;
    const sessionSk = buildSessionSk(legacy.startedAt, legacy.sessionId);
    await db.client.send(
      new PutCommand({
        TableName: db.tableName,
        Item: { PK: USER_PK, SK: sessionSk, type: ItemType.Session, ...old },
      }),
    );

    const first = await repo.autosave(
      save(sessionSk, TAB_A, 0, { notes: 'De la pestaña A' }, { takeOver: true }),
    );
    expect(first).toMatchObject({ notesKept: false });
    expect(first.session).toMatchObject({
      ownerTabId: TAB_A,
      revision: 1,
      notes: 'De la pestaña A',
    });

    const stale = await repo.autosave(
      save(sessionSk, TAB_B, 0, { notes: 'Vieja de la pestaña B' }, { takeOver: true }),
    );
    expect(stale.notesKept).toBe(true);
    expect(stale.session).toMatchObject({
      ownerTabId: TAB_B,
      revision: 2,
      notes: 'De la pestaña A',
    });
    expect(await rawItem(db, sessionSk)).toMatchObject({
      ownerTabId: TAB_B,
      notes: 'De la pestaña A',
    });
  });

  it('workSecondsAccumulated never goes down, not even in a take-over (NFR2.14)', async () => {
    const { repo } = await freshRepo();
    const { sessionSk } = await repo.createSession(buildOwnedSession(TAB_A, 0));
    await repo.autosave(save(sessionSk, TAB_A, 0, { workSecondsAccumulated: 1500 }));

    const lower = await repo.autosave(save(sessionSk, TAB_A, 1, { workSecondsAccumulated: 120 }));
    const takeOver = await repo.autosave(
      save(sessionSk, TAB_B, 2, { workSecondsAccumulated: 0 }, { takeOver: true }),
    );

    expect(lower.session.workSecondsAccumulated).toBe(1500);
    expect(takeOver.session.workSecondsAccumulated).toBe(1500);
    expect((await repo.getActiveSession())?.session.workSecondsAccumulated).toBe(1500);
  });

  it('a write between the read and the write is retried once, and a second one answers CONFLICT', async () => {
    const { db, repo } = await freshRepo();
    const { sessionSk } = await repo.createSession(buildOwnedSession(TAB_A, 0));

    const retried = await createSessionsRepo(racingDb(db, 1)).autosave(
      save(sessionSk, TAB_A, 0, { notes: 'tras un choque' }, { takeOver: true }),
    );
    // The retry read again: it saw revision 1, newer than the base 0, so the stored notes stay.
    expect(retried.notesKept).toBe(true);
    expect(retried.session).toMatchObject({ revision: 2, notes: '' });

    const error = await rejection(
      createSessionsRepo(racingDb(db, 2)).autosave(
        save(sessionSk, TAB_A, 2, {}, { takeOver: true }),
      ),
    );
    expect(error.reason).toBe('CONFLICT');
    expect(error.session?.revision).toBe(4);
    expect(await rawItem(db, sessionSk)).toMatchObject({ revision: 4, notes: '' });
  });

  it('discarding frees the active session, writes the idempotency record and leaves LAST_CLOSED as it was (NFR2.17)', async () => {
    const { db, repo } = await freshRepo();
    const previous = {
      closingNote: 'Mañana sigo con Ingress',
      closedAt: '2026-11-26T20:00:00.000Z',
    };
    await db.client.send(
      new PutCommand({
        TableName: db.tableName,
        Item: {
          PK: USER_PK,
          SK: LAST_CLOSED_SK,
          type: ItemType.LastClosed,
          ...previous,
          sessionId: 'older',
        },
      }),
    );
    const { session, sessionSk } = await repo.createSession(buildOwnedSession(TAB_A, 0));
    const idempotency = createIdempotencyRepo(db);
    const key = buildIdempotencyKey();
    const discardedAt = new Date(FIXED_NOW + 60_000).toISOString();

    await repo.discardSession({
      sessionSk,
      sessionId: session.sessionId,
      discardedAt,
      idempotency: idempotency.buildPut(
        { key, route: 'discard', bodyHash: 'h', response: { status: 200, body: {} } },
        FIXED_NOW,
      ),
    });

    expect(await rawItem(db, ACTIVE_SESSION_SK)).toBeUndefined();
    expect(await rawItem(db, sessionSk)).toMatchObject({ status: 'discarded', discardedAt });
    await expect(repo.getLastClosed()).resolves.toEqual({ ...previous, sessionId: 'older' });
    await expect(idempotency.get(key, FIXED_NOW)).resolves.toMatchObject({ route: 'discard' });
    const again = await repo
      .discardSession({ sessionSk, sessionId: session.sessionId, discardedAt })
      .catch((e: unknown) => e);
    expect((again as SessionConflictError).reason).toBe('SESSION_NOT_ACTIVE');
  });

  it('resolves the source name, and "Fuente eliminada" once the source is removed (BR11.5)', async () => {
    const { goals, repo } = await freshRepo();
    const source = buildSource(SESSION_GOAL_ID, 'Curso de KodeKloud');
    await goals.addSource(source);
    const { session } = await repo.createSession(
      buildOwnedSession(TAB_A, 0, { sourceId: source.sourceId }),
    );

    await expect(resolveSourceName(goals, session)).resolves.toBe('Curso de KodeKloud');
    await goals.removeSource(SESSION_GOAL_ID, source.sourceId);
    await expect(resolveSourceName(goals, session)).resolves.toBe(DELETED_SOURCE_NAME);
    await expect(resolveSourceName(goals, { ...session, sourceId: null })).resolves.toBeUndefined();
  });
});
