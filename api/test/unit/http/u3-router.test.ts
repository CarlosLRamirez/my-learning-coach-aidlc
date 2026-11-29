// U3 routes through the whole app with a mocked DynamoDB client (no network): the autosave and
// its 409 codes, the discard, the health version and the operation names (NFR8.11).
import { beforeEach, describe, expect, it } from 'vitest';
import { mockClient } from 'aws-sdk-client-mock';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { createApp } from '../../../src/app';
import { ACTIVE_SESSION_SK, ItemType, sessionSk } from '../../../src/domain/keys';
import type { StudySession } from '../../../src/domain/entities';
import { TAB_A, TAB_B, buildOwnedSession } from '../../fixtures';
import { apiEvent, jsonBody } from './events';

const ddbMock = mockClient(DynamoDBDocumentClient);
const logs: Record<string, unknown>[] = [];

function app(version?: string) {
  const client = DynamoDBDocumentClient.from(new DynamoDBClient({ region: 'us-east-1' }));
  return createApp({
    db: { client, tableName: 'mlc-data' },
    clock: { now: () => Date.parse('2026-11-27T16:00:00.000Z') },
    logger: { request: (entry) => logs.push(entry) },
    version,
  });
}

const getKey = (sk: string) => ({ Key: { PK: 'USER', SK: sk } });

/** Stores `session` as the active one in the mocked table. */
function storeActive(session: StudySession) {
  const sk = sessionSk(session.startedAt, session.sessionId);
  ddbMock
    .on(GetCommand, getKey(ACTIVE_SESSION_SK))
    .resolves({ Item: { sessionSk: sk, sessionId: session.sessionId } });
  ddbMock
    .on(GetCommand, getKey(sk))
    .resolves({ Item: { PK: 'USER', SK: sk, type: ItemType.Session, ...session } });
  return sk;
}

const patch = (session: StudySession, body: Record<string, unknown>, key = 'autosave-key-0001') =>
  apiEvent('PATCH', `/api/sessions/${session.sessionId}`, {
    body: {
      notes: 'Ingress con TLS',
      pomodoroPhase: 'work',
      pomodoroCycle: 1,
      phaseRemainingSeconds: 900,
      workSecondsAccumulated: 600,
      paused: false,
      ...body,
    },
    headers: { 'idempotency-key': key },
  });

beforeEach(() => {
  ddbMock.reset();
  ddbMock.on(GetCommand).resolves({});
  logs.length = 0;
});

describe('router (U3)', () => {
  it('a PATCH without tabId answers 400 before reading the table', async () => {
    const session = buildOwnedSession(TAB_A, 0);
    const result = await app()(patch(session, { baseRevision: 0 }));

    expect(result.statusCode).toBe(400);
    expect(jsonBody(result)).toMatchObject({
      error: { code: 'VALIDATION_FAILED', fields: { tabId: expect.any(String) } },
    });
    expect(ddbMock.calls()).toHaveLength(0);
    expect(logs.at(-1)).toMatchObject({ operation: 'sessions.autosave', status: 400 });
  });

  it('answers each autosave 409 with its code and the stored session, logged with its errorCode', async () => {
    const owned = buildOwnedSession(TAB_A, 3);
    storeActive(owned);
    const taken = await app()(patch(owned, { tabId: TAB_B, baseRevision: 3 }));
    const stale = await app()(patch(owned, { tabId: TAB_A, baseRevision: 1 }));
    ddbMock.on(UpdateCommand).rejects({ name: 'ConditionalCheckFailedException' });
    const conflict = await app()(patch(owned, { tabId: TAB_A, baseRevision: 3 }));
    storeActive({ ...owned, status: 'completed' });
    const notActive = await app()(patch(owned, { tabId: TAB_A, baseRevision: 3 }));

    const codes = [taken, stale, conflict, notActive].map((result) => [
      result.statusCode,
      (jsonBody(result).error as { code: string }).code,
    ]);
    expect(codes).toEqual([
      [409, 'SESSION_TAKEN'],
      [409, 'REVISION_STALE'],
      [409, 'CONFLICT'],
      [409, 'SESSION_NOT_ACTIVE'],
    ]);
    expect(jsonBody(taken).session).toMatchObject({ ownerTabId: TAB_A, revision: 3 });
    expect(ddbMock.commandCalls(UpdateCommand)).toHaveLength(2); // the write and its one retry
    expect(logs.map((entry) => entry.errorCode)).toEqual([
      'SESSION_TAKEN',
      'REVISION_STALE',
      'CONFLICT',
      'SESSION_NOT_ACTIVE',
    ]);
  });

  it('a discard without the sub claim answers 401 with no data and touches nothing', async () => {
    const result = await app()(
      apiEvent('POST', '/api/sessions/s-1/discard', {
        sub: null,
        headers: { 'idempotency-key': 'discard-key-0001' },
      }),
    );
    expect(result.statusCode).toBe(401);
    expect(jsonBody(result)).toEqual({
      error: { code: 'UNAUTHORIZED', message: 'Tu sesión terminó. Entra de nuevo.' },
    });
    expect(ddbMock.calls()).toHaveLength(0);
    expect(logs.at(-1)).toMatchObject({ operation: 'sessions.discard', status: 401 });
  });

  it('GET /api/health answers the published function version', async () => {
    const result = await app('42')(apiEvent('GET', '/api/health', { sub: null }));
    expect(result.statusCode).toBe(200);
    expect(jsonBody(result)).toEqual({ status: 'ok', version: '42' });
    expect(ddbMock.calls()).toHaveLength(0);
  });

  it('logs sessions.autosave, sessions.takeOver and sessions.discard by name (NFR8.11)', async () => {
    const owned = buildOwnedSession(TAB_A, 0);
    storeActive(owned);
    ddbMock.on(UpdateCommand).resolves({});
    ddbMock.on(TransactWriteCommand).resolves({});
    const handler = app();

    await handler(patch(owned, { tabId: TAB_A, baseRevision: 0 }, 'autosave-key-0002'));
    await handler(patch(owned, { tabId: TAB_B, baseRevision: 0, takeOver: true }, 'take-key-0001'));
    const discarded = await handler(
      apiEvent('POST', `/api/sessions/${owned.sessionId}/discard`, {
        headers: { 'idempotency-key': 'discard-key-0002' },
      }),
    );

    expect(logs.map((entry) => [entry.operation, entry.status])).toEqual([
      ['sessions.autosave', 200],
      ['sessions.takeOver', 200],
      ['sessions.discard', 200],
    ]);
    expect(jsonBody(discarded)).toMatchObject({ status: 'discarded' });
  });

  it('an accepted autosave is one conditional UpdateItem, with no transaction and no IDEMP# item', async () => {
    const owned = buildOwnedSession(TAB_A, 0);
    const sk = storeActive(owned);
    ddbMock.on(UpdateCommand).resolves({});

    const result = await app()(patch(owned, { tabId: TAB_A, baseRevision: 0 }, 'one-write-key-1'));

    expect(result.statusCode).toBe(200);
    expect(jsonBody(result)).toMatchObject({ revision: 1, notes: 'Ingress con TLS' });
    expect(jsonBody(result)).not.toHaveProperty('lastSaveKey');
    const [update] = ddbMock.commandCalls(UpdateCommand);
    expect(update?.args[0].input).toMatchObject({
      Key: { PK: 'USER', SK: sk },
      ConditionExpression: '#status = :active AND revision = :read',
      ExpressionAttributeValues: { ':read': 0, ':next': 1, ':key': 'one-write-key-1' },
    });
    expect(ddbMock.commandCalls(TransactWriteCommand)).toHaveLength(0);
    expect(
      ddbMock
        .commandCalls(GetCommand)
        .some((call) => String(call.args[0].input.Key?.SK).startsWith('IDEMP#')),
    ).toBe(false);
  });
});
