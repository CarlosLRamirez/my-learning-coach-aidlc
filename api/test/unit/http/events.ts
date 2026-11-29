// Builds API Gateway HTTP API (payload v2) events as the JWT authorizer delivers them.
import type { ApiEvent } from '../../../src/http/router';

export interface EventOptions {
  body?: unknown;
  headers?: Record<string, string>;
  sub?: string | null;
  /** Query string parameters, e.g. `{ status: 'waiting' }` (U2). */
  query?: Record<string, string>;
}

export function apiEvent(method: string, path: string, options: EventOptions = {}): ApiEvent {
  const sub = options.sub === undefined ? 'user-sub-1' : options.sub;
  const claims: Record<string, string> = sub === null ? {} : { sub, username: 'testuser' };
  return {
    version: '2.0',
    routeKey: `${method} ${path}`,
    rawPath: path,
    rawQueryString: new URLSearchParams(options.query ?? {}).toString(),
    ...(options.query ? { queryStringParameters: options.query } : {}),
    headers: { 'content-type': 'application/json', ...(options.headers ?? {}) },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    isBase64Encoded: false,
    requestContext: {
      accountId: '000000000000',
      apiId: 'api',
      domainName: 'example.test',
      domainPrefix: 'example',
      requestId: `req-${Math.random().toString(16).slice(2)}`,
      routeKey: `${method} ${path}`,
      stage: '$default',
      time: '27/Nov/2026:15:00:00 +0000',
      timeEpoch: 1795791600000,
      http: { method, path, protocol: 'HTTP/1.1', sourceIp: '127.0.0.1', userAgent: 'test' },
      authorizer: { principalId: '', integrationLatency: 0, jwt: { claims, scopes: [] } },
    },
  } as ApiEvent;
}

export function jsonBody(result: { body?: string }): Record<string, unknown> {
  return JSON.parse(result.body ?? 'null') as Record<string, unknown>;
}
