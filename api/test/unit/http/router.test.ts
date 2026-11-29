import { beforeEach, describe, expect, it } from 'vitest';
import { mockClient } from 'aws-sdk-client-mock';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  TransactWriteCommand,
  type TransactWriteCommandInput,
} from '@aws-sdk/lib-dynamodb';
import { createApp } from '../../../src/app';
import { ItemType, sessionSk } from '../../../src/domain/keys';
import { INTERNAL_ERROR_MESSAGE } from '../../../src/http/errors';
import { buildActiveSession, buildGoal } from '../../fixtures';
import { apiEvent, jsonBody } from './events';

const ddbMock = mockClient(DynamoDBDocumentClient);
const logs: string[] = [];

function app() {
  const client = DynamoDBDocumentClient.from(new DynamoDBClient({ region: 'us-east-1' }));
  return createApp({
    db: { client, tableName: 'mlc-data' },
    clock: { now: () => Date.parse('2026-11-27T16:00:00.000Z') },
    logger: { request: (entry) => logs.push(JSON.stringify(entry)) },
  });
}

const getKey = (sk: string) => ({ Key: { PK: 'USER', SK: sk } });

beforeEach(() => {
  ddbMock.reset();
  logs.length = 0;
});

describe('router', () => {
  it('GET /api/health answers 200 {status: ok} without touching the table', async () => {
    const result = await app()(apiEvent('GET', '/api/health', { sub: null }));
    expect(result.statusCode).toBe(200);
    // U3 (plan Assumptions): the body also carries the function version; none is set here.
    expect(jsonBody(result)).toEqual({ status: 'ok', version: 'unknown' });
    expect(ddbMock.calls()).toHaveLength(0);
  });

  it('answers 401 with no data when the sub claim is missing (BR1.1)', async () => {
    const result = await app()(apiEvent('GET', '/api/goals/active', { sub: null }));
    expect(result.statusCode).toBe(401);
    expect(Object.keys(jsonBody(result))).toEqual(['error']);
    expect(ddbMock.calls()).toHaveLength(0);
  });

  it('GET /api/goals/active answers 404 without a goal, then 200 with it', async () => {
    const aggregate = buildGoal();
    ddbMock
      .on(GetCommand, getKey('ACTIVE_GOAL'))
      .resolvesOnce({})
      .resolves({
        Item: {
          PK: 'USER',
          SK: 'ACTIVE_GOAL',
          type: ItemType.ActiveGoal,
          goalId: aggregate.goal.goalId,
        },
      });
    ddbMock.on(QueryCommand).resolves({
      Items: [
        { PK: 'USER', SK: `GOAL#${aggregate.goal.goalId}`, type: ItemType.Goal, ...aggregate.goal },
        ...aggregate.milestones.map((m) => ({
          PK: 'USER',
          SK: `x#${m.milestoneId}`,
          type: ItemType.Milestone,
          ...m,
        })),
      ],
    });
    const handler = app();

    const first = await handler(apiEvent('GET', '/api/goals/active'));
    expect(first.statusCode).toBe(404);
    expect(jsonBody(first)).toMatchObject({ error: { code: 'NO_ACTIVE_GOAL' } });

    const second = await handler(apiEvent('GET', '/api/goals/active'));
    expect(second.statusCode).toBe(200);
    expect(jsonBody(second)).toMatchObject({
      goalId: aggregate.goal.goalId,
      progress: { completed: 0, total: 4, percent: 0 },
      readyToStudy: true,
    });
  });

  it('POST /api/goals without Idempotency-Key answers 400 and writes nothing', async () => {
    const result = await app()(apiEvent('POST', '/api/goals', { body: { name: 'x' } }));
    expect(result.statusCode).toBe(400);
    expect(jsonBody(result)).toMatchObject({
      error: { fields: { 'Idempotency-Key': expect.any(String) } },
    });
    expect(ddbMock.commandCalls(TransactWriteCommand)).toHaveLength(0);
  });

  it('an invalid body answers 400 with fields', async () => {
    ddbMock.on(GetCommand).resolves({});
    const result = await app()(
      apiEvent('POST', '/api/goals', {
        body: { name: '', deadline: '2027-02-30', milestones: [] },
        headers: { 'Idempotency-Key': 'key-invalid-body' },
      }),
    );
    expect(result.statusCode).toBe(400);
    const { error } = jsonBody(result) as { error: { fields: Record<string, string> } };
    expect(Object.keys(error.fields).sort()).toEqual([
      'deadline',
      'doneDefinition',
      'milestones',
      'name',
    ]);
    expect(ddbMock.commandCalls(TransactWriteCommand)).toHaveLength(0);
  });

  it('an unknown route answers 404 as JSON', async () => {
    const result = await app()(apiEvent('GET', '/api/nothing-here'));
    expect(result.statusCode).toBe(404);
    expect(result.headers?.['content-type']).toContain('application/json');
    expect(jsonBody(result)).toMatchObject({ error: { code: 'ROUTE_NOT_FOUND' } });
  });

  it('an internal error answers 500 without details and logs only its code', async () => {
    ddbMock
      .on(GetCommand)
      .rejects(Object.assign(new Error('secret internal detail'), { name: 'ServiceUnavailable' }));
    const result = await app()(apiEvent('GET', '/api/sessions/active'));
    expect(result.statusCode).toBe(500);
    expect(jsonBody(result)).toEqual({
      error: { code: 'INTERNAL', message: INTERNAL_ERROR_MESSAGE },
    });
    expect(result.body).not.toContain('secret');
    expect(logs.at(-1)).toContain('DB_ServiceUnavailable');
  });

  it('repeating the close with the same key does not write twice', async () => {
    const session = buildActiveSession();
    const sk = sessionSk(session.startedAt, session.sessionId);
    let storedKey: Record<string, unknown> | undefined;
    ddbMock
      .on(GetCommand, getKey('IDEMP#close-key-123'))
      .callsFake(() => (storedKey ? { Item: storedKey } : {}));
    ddbMock
      .on(GetCommand, getKey('ACTIVE_SESSION'))
      .resolves({ Item: { sessionSk: sk, sessionId: session.sessionId } });
    ddbMock
      .on(GetCommand, getKey(sk))
      .resolves({ Item: { PK: 'USER', SK: sk, type: ItemType.Session, ...session } });
    ddbMock.on(TransactWriteCommand).callsFake((input: TransactWriteCommandInput) => {
      storedKey = input.TransactItems?.find((item) =>
        String(item.Put?.Item?.SK).startsWith('IDEMP#'),
      )?.Put?.Item;
      return {};
    });
    const handler = app();
    const event = () =>
      apiEvent('POST', `/api/sessions/${session.sessionId}/close`, {
        body: { closingNote: 'Mañana sigo', goalMet: true, closedLocalDay: '2026-11-27' },
        headers: { 'idempotency-key': 'close-key-123' },
      });

    const first = await handler(event());
    const second = await handler(event());

    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    expect(jsonBody(second)).toEqual(jsonBody(first));
    expect(jsonBody(first)).toMatchObject({ status: 'completed', closingNote: 'Mañana sigo' });
    expect(ddbMock.commandCalls(TransactWriteCommand)).toHaveLength(1);
  });
});
