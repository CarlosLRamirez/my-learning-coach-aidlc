import { describe, expect, it } from 'vitest';
import { createLogger } from '../../../src/http/logger';
import { createApp } from '../../../src/app';
import { createDb } from '../../../src/repo/db';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { apiEvent } from './events';

function captureLogger() {
  const lines: string[] = [];
  return { lines, logger: createLogger((line) => lines.push(line)) };
}

describe('request logger', () => {
  it('writes one JSON line with only the allowed fields', () => {
    const { lines, logger } = captureLogger();
    logger.request({
      requestId: 'r-1',
      operation: 'GET /api/health',
      status: 200,
      durationMs: 3,
      ip: '10.0.0.1',
      headers: { authorization: 'Bearer abc' },
    });
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toEqual({
      requestId: 'r-1',
      operation: 'GET /api/health',
      status: 200,
      durationMs: 3,
    });
  });

  it('never writes notes, goals or tokens that reach the router', async () => {
    const { lines, logger } = captureLogger();
    // Unreachable local endpoint: this test must never reach a real AWS endpoint.
    const client = DynamoDBDocumentClient.from(
      new DynamoDBClient({ region: 'us-east-1', endpoint: 'http://127.0.0.1:9', maxAttempts: 1 }),
    );
    const app = createApp({ db: createDb({ tableName: 'mlc-data', client }), logger });
    const event = apiEvent('PATCH', '/api/sessions/s-1', {
      body: { notes: 'NOTA-SECRETA-DE-PRUEBA', workSecondsAccumulated: -1 },
      headers: { authorization: 'Bearer TOKEN-SECRETO', 'idempotency-key': 'k-12345678' },
    });

    await app(event);

    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain('NOTA-SECRETA');
    expect(lines[0]).not.toContain('TOKEN-SECRETO');
    expect(Object.keys(JSON.parse(lines[0]!)).sort()).toEqual(
      ['durationMs', 'errorCode', 'operation', 'requestId', 'status'].sort(),
    );
  });

  it('records the errorCode of a failed request', () => {
    const { lines, logger } = captureLogger();
    logger.request({
      requestId: 'r-2',
      operation: 'POST /api/goals',
      status: 409,
      errorCode: 'ACTIVE_GOAL_EXISTS',
      durationMs: 12,
    });
    expect(JSON.parse(lines[0]!)).toMatchObject({ status: 409, errorCode: 'ACTIVE_GOAL_EXISTS' });
  });
});
