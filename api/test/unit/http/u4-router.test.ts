// U4 routes through the whole app with a mocked DynamoDB client (no network): authorization,
// the validation of `today` (NFR1.23), the shape of C4, the 404 of a goal, the log line
// (NFR8.13) and routes.json against the router's route table (plan, point 3).
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { mockClient } from 'aws-sdk-client-mock';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { createApp } from '../../../src/app';
import { ItemType, PROGRESS_BACKFILLED_SK, closedSk } from '../../../src/domain/keys';
import { patternOf, routeTable } from '../../../src/http/router';
import { apiEvent, jsonBody } from './events';

const ddbMock = mockClient(DynamoDBDocumentClient);
const logs: Record<string, unknown>[] = [];

function app() {
  const client = DynamoDBDocumentClient.from(new DynamoDBClient({ region: 'us-east-1' }));
  return createApp({
    db: { client, tableName: 'mlc-data' },
    clock: { now: () => Date.parse('2026-11-27T16:00:00.000Z') },
    logger: { request: (entry) => logs.push(entry) },
  });
}

function closedItem(day: string, goalMet: boolean, sessionId: string) {
  const closedAt = `${day}T20:00:00.000Z`;
  return {
    PK: 'USER',
    SK: closedSk(day, closedAt, sessionId),
    type: ItemType.ClosedSession,
    sessionId,
    closedLocalDay: day,
    goalMet,
    closedAt,
  };
}

beforeEach(() => {
  ddbMock.reset();
  ddbMock.on(GetCommand).resolves({});
  ddbMock
    .on(GetCommand, { Key: { PK: 'USER', SK: PROGRESS_BACKFILLED_SK } })
    .resolves({ Item: { PK: 'USER', SK: PROGRESS_BACKFILLED_SK, backfilledAt: 'x' } });
  logs.length = 0;
});

describe('router (U4)', () => {
  it('without a token both new reads answer 401 and touch nothing (NFR1.22)', async () => {
    const handler = app();
    for (const path of ['/api/progress', '/api/goals/g-1']) {
      const result = await handler(
        apiEvent('GET', path, { sub: null, query: { today: '2026-11-27' } }),
      );
      expect(result.statusCode).toBe(401);
      expect(jsonBody(result)).toMatchObject({ error: { code: 'UNAUTHORIZED' } });
    }
    expect(ddbMock.calls()).toHaveLength(0);
  });

  it('an invalid or far `today` answers 400 before reading the table (NFR1.23)', async () => {
    const handler = app();
    const queries: Record<string, string>[] = [
      { today: '2026-02-31' },
      { today: '2026-12-05' },
      {},
    ];
    for (const query of queries) {
      const result = await handler(apiEvent('GET', '/api/progress', { query }));
      expect(result.statusCode).toBe(400);
      expect(jsonBody(result)).toMatchObject({
        error: { code: 'VALIDATION_FAILED', fields: { today: 'El día local no es válido.' } },
      });
    }
    expect(ddbMock.calls()).toHaveLength(0);
  });

  it('answers C4 as functional-spec.md changes it: plant with levelName and lastEvent, 21 days', async () => {
    ddbMock.on(QueryCommand).resolves({
      Items: [closedItem('2026-11-26', true, 's-1'), closedItem('2026-11-27', true, 's-2')],
    });
    const result = await app()(
      apiEvent('GET', '/api/progress', { query: { today: '2026-11-27' } }),
    );

    expect(result.statusCode).toBe(200);
    expect(result.headers).toMatchObject({ 'cache-control': 'no-store' });
    const body = jsonBody(result) as {
      plant: unknown;
      days: { date: string; studied: boolean; isToday: boolean; isFuture: boolean }[];
    };
    expect(body.plant).toEqual({
      level: 3,
      levelName: 'plantaPequena',
      state: 'alive',
      lastEvent: 'grew',
    });
    expect(body.days).toHaveLength(21);
    expect(body.days[18]).toEqual({
      date: '2026-11-27',
      studied: true,
      isToday: true,
      isFuture: false,
    });
    expect(body.days[20]).toEqual({
      date: '2026-11-29',
      studied: false,
      isToday: false,
      isFuture: true,
    });
    // One strong query over the CLOSED# records only, with a projection (NFR3.11).
    const queries = ddbMock.commandCalls(QueryCommand);
    expect(queries).toHaveLength(1);
    expect(queries[0]?.args[0].input).toMatchObject({
      ConsistentRead: true,
      KeyConditionExpression: 'PK = :pk AND SK BETWEEN :from AND :to',
      ExpressionAttributeValues: { ':from': 'CLOSED#' },
    });
  });

  it('GET /api/goals/{goalId} answers 404 for a missing goal and never shadows /api/goals/active', async () => {
    ddbMock.on(QueryCommand).resolves({ Items: [] });
    const handler = app();
    const missing = await handler(apiEvent('GET', '/api/goals/no-existe'));
    expect(missing.statusCode).toBe(404);
    expect(jsonBody(missing)).toMatchObject({ error: { code: 'GOAL_NOT_FOUND' } });

    const active = await handler(apiEvent('GET', '/api/goals/active'));
    expect(active.statusCode).toBe(404);
    expect(jsonBody(active)).toMatchObject({ error: { code: 'NO_ACTIVE_GOAL' } });
    expect(logs.map((line) => line.operation)).toEqual(['goals.get', 'GET /api/goals/active']);
  });

  it('logs progress.get with sessionsRead and durationMs, and nothing about the days (NFR8.13)', async () => {
    ddbMock.on(QueryCommand).resolves({
      Items: [
        closedItem('2026-11-25', false, 's-1'),
        closedItem('2026-11-26', true, 's-2'),
        closedItem('2026-11-27', true, 's-3'),
      ],
    });
    await app()(apiEvent('GET', '/api/progress', { query: { today: '2026-11-27' } }));

    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      operation: 'progress.get',
      status: 200,
      sessionsRead: 3,
      durationMs: expect.any(Number),
    });
    expect(JSON.stringify(logs[0])).not.toContain('2026-11');
  });

  it('routes.json is exactly the route table of the router, and every template matches its route', () => {
    const file = JSON.parse(
      readFileSync(new URL('../../../src/http/routes.json', import.meta.url), 'utf8'),
    ) as { routes: Record<string, boolean> };
    const table = routeTable();
    expect(file.routes).toEqual(table);
    expect(Object.keys(table)).toHaveLength(25);
    expect(table).toMatchObject({
      'GET /api/progress': true,
      'GET /api/goals/{goalId}': true,
      'POST /api/sessions/{id}/discard': true,
      'GET /api/health': false,
    });
    for (const key of Object.keys(table)) {
      const path = key.split(' ')[1] ?? '';
      expect(patternOf(path).test(path.replace(/\{[A-Za-z]+\}/g, 'abc-123'))).toBe(true);
    }
  });
});
