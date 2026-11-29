import { afterAll, describe, expect, inject, it } from 'vitest';
import { GetCommand } from '@aws-sdk/lib-dynamodb';
import { createDb, ConditionFailedError, type Db } from '../../src/repo/db';
import { createSessionsRepo } from '../../src/repo/sessionsRepo';
import { createGoalsRepo } from '../../src/repo/goalsRepo';
import { ACTIVE_SESSION_SK, LAST_CLOSED_SK, USER_PK } from '../../src/domain/keys';
import type { StudySession } from '../../src/domain/entities';
import { FIXED_NOW, buildActiveSession, seedSessionGoal } from '../fixtures';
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

function closedVersion(session: StudySession): StudySession {
  return {
    ...session,
    status: 'completed',
    closedAt: new Date(FIXED_NOW + 3_000_000).toISOString(),
    closedLocalDay: '2026-11-27',
    closingNote: 'Mañana sigo con Ingress',
    goalMet: true,
    workSecondsAccumulated: 3000,
  };
}

afterAll(async () => {
  await Promise.all(tables.map((table) => deleteTestTable(endpoint, table)));
});

describe('sessionsRepo against DynamoDB Local', () => {
  it('creates a session and reads it back as the active session through the pointer', async () => {
    const { db, repo } = await freshRepo();
    const session = buildActiveSession();
    const created = await repo.createSession(session);

    const pointer = await rawItem(db, ACTIVE_SESSION_SK);
    expect(pointer?.sessionSk).toBe(created.sessionSk);
    expect(pointer?.sessionId).toBe(session.sessionId);
    await expect(repo.getActiveSession()).resolves.toEqual(created);
    await expect(repo.findSessionById(session.sessionId)).resolves.toEqual(created);
  });

  it('rejects a second active session with a conflict (BR3.3)', async () => {
    const { repo } = await freshRepo();
    const first = await repo.createSession(buildActiveSession());

    const error = await repo.createSession(buildActiveSession()).catch((e: unknown) => e);
    expect((error as ConditionFailedError).reason).toBe('ACTIVE_SESSION_EXISTS');
    expect((await repo.getActiveSession())?.session.sessionId).toBe(first.session.sessionId);
  });

  it('rejects updating the notes of a closed session', async () => {
    const { repo } = await freshRepo();
    const { session, sessionSk } = await repo.createSession(buildActiveSession());
    await repo.closeSession({ sessionSk, closed: closedVersion(session), extraItems: [] });

    const error = await repo
      .updateNotes(sessionSk, { notes: 'tarde', clientUpdatedAt: new Date().toISOString() })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConditionFailedError);
    expect((error as ConditionFailedError).reason).toBe('SESSION_NOT_ACTIVE');
  });

  it('saves notes and never lowers workSecondsAccumulated', async () => {
    const { repo } = await freshRepo();
    const { sessionSk } = await repo.createSession(buildActiveSession());

    const first = await repo.updateNotes(sessionSk, {
      notes: 'Primera nota',
      workSecondsAccumulated: 600,
      clientUpdatedAt: '2026-11-27T15:10:00.000Z',
    });
    expect(first.workSecondsAccumulated).toBe(600);

    const second = await repo.updateNotes(sessionSk, {
      notes: 'Segunda nota',
      workSecondsAccumulated: 120,
      clientUpdatedAt: '2026-11-27T15:11:00.000Z',
    });
    expect(second.notes).toBe('Segunda nota');
    expect(second.workSecondsAccumulated).toBe(600);
    expect((await repo.getActiveSession())?.session.workSecondsAccumulated).toBe(600);
  });

  it('closes the session, removes ACTIVE_SESSION and writes LAST_CLOSED together', async () => {
    const { db, repo } = await freshRepo();
    const { session, sessionSk } = await repo.createSession(buildActiveSession());
    const closed = closedVersion(session);

    await repo.closeSession({ sessionSk, closed, extraItems: [] });

    expect(await rawItem(db, ACTIVE_SESSION_SK)).toBeUndefined();
    await expect(repo.getActiveSession()).resolves.toBeNull();
    await expect(repo.getLastClosed()).resolves.toEqual({
      closingNote: closed.closingNote,
      closedAt: closed.closedAt,
      sessionId: session.sessionId,
    });
    const found = await repo.findSessionById(session.sessionId);
    expect(found?.session).toMatchObject({ status: 'completed', closingNote: closed.closingNote });
  });

  it('writes nothing when one condition of the close transaction fails', async () => {
    const { db, repo, goals } = await freshRepo();
    const { session, sessionSk } = await repo.createSession(buildActiveSession());
    const extraItems: Parameters<typeof repo.closeSession>[0]['extraItems'] = [];
    // A milestone that does not belong to the goal makes the whole transaction fail (C5).
    goals.completeMilestones(
      session.goalId,
      ['not-a-milestone'],
      extraItems,
      closedVersion(session).closedAt!,
    );

    const error = await repo
      .closeSession({ sessionSk, closed: closedVersion(session), extraItems })
      .catch((e: unknown) => e);

    expect((error as ConditionFailedError).reason).toBe('MILESTONE_NOT_IN_GOAL');
    expect((await repo.getActiveSession())?.session.status).toBe('active');
    expect(await rawItem(db, LAST_CLOSED_SK)).toBeUndefined();
  });
});
