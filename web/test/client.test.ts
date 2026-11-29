import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  createApiClient,
  LOAD_FAILED_MESSAGE,
  REQUEST_TIMEOUT_MS,
  SAVE_FAILED_MESSAGE,
} from '../src/api/client';
import { jsonResponse } from './helpers';

type FetchFn = typeof fetch;

function setup(responses: (Response | Error)[]) {
  const queue = [...responses];
  const fetchFn = vi.fn<FetchFn>(async () => {
    const next = queue.shift();
    if (!next) throw new Error('unexpected call');
    if (next instanceof Error) throw next;
    return next;
  });
  const sleep = vi.fn(async (_ms: number) => undefined);
  const onUnauthorized = vi.fn();
  let keys = 0;
  const client = createApiClient({
    getAccessToken: async () => 'access-token',
    onUnauthorized,
    fetchFn,
    sleep,
    random: () => 0.5,
    newKey: () => `key-${++keys}`,
  });
  return { client, fetchFn, sleep, onUnauthorized };
}

const headersOf = (call: Parameters<FetchFn>) => (call[1]?.headers ?? {}) as Record<string, string>;

afterEach(() => {
  vi.useRealTimers();
});

describe('api client', () => {
  it('retries 5xx and network failures after 1 s, 2 s and 4 s plus jitter', async () => {
    const { client, fetchFn, sleep } = setup([
      jsonResponse(503, {}),
      new TypeError('Failed to fetch'),
      jsonResponse(500, {}),
      jsonResponse(200, { status: 'ok' }),
    ]);
    await expect(client.request('GET', '/api/health')).resolves.toEqual({ status: 'ok' });
    expect(fetchFn).toHaveBeenCalledTimes(4);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([1125, 2125, 4125]);
  });

  it('never retries a 4xx and keeps its fields', async () => {
    const { client, fetchFn } = setup([
      jsonResponse(400, {
        error: { code: 'VALIDATION_FAILED', message: 'Revisa', fields: { name: 'Falta' } },
      }),
    ]);
    const error = await client
      .createGoal({ name: '', doneDefinition: '', deadline: '', milestones: [] })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, fields: { name: 'Falta' } });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('never retries a 429 from the rate limit', async () => {
    const { client, fetchFn } = setup([jsonResponse(429, { message: 'Too Many Requests' })]);
    await expect(client.getActiveGoal()).rejects.toMatchObject({ status: 429 });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('cuts each request at 10 s and treats it as a network failure', async () => {
    vi.useFakeTimers();
    const signals: AbortSignal[] = [];
    const fetchFn = vi.fn<FetchFn>(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal as AbortSignal;
          signals.push(signal);
          signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        }),
    );
    const client = createApiClient({
      getAccessToken: async () => 'token',
      onUnauthorized: vi.fn(),
      fetchFn,
      sleep: async () => undefined,
    });
    const pending = client.request('GET', '/api/goals/active').catch((e: unknown) => e);

    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1);
    expect(signals[0]?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(signals[0]?.aborted).toBe(true);
    for (let i = 0; i < 3; i += 1) await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);

    const error = await pending;
    expect(error).toMatchObject({ status: 0, code: 'NETWORK', message: LOAD_FAILED_MESSAGE });
    expect(fetchFn).toHaveBeenCalledTimes(4);
  });

  it('sends the same Idempotency-Key on every retry of a write, and none on reads', async () => {
    const { client, fetchFn } = setup([
      jsonResponse(502, {}),
      jsonResponse(200, { sessionId: 's-1' }),
      jsonResponse(200, { status: 'ok' }),
    ]);
    await client.saveNotes('s-1', {
      notes: 'n',
      workSecondsAccumulated: 10,
      clientUpdatedAt: '2026-11-27T15:00:00.000Z',
    });
    await client.request('GET', '/api/health');

    const [first, second, read] = fetchFn.mock.calls.map(headersOf);
    expect(first?.['Idempotency-Key']).toBe('key-1');
    expect(second?.['Idempotency-Key']).toBe('key-1');
    expect(read?.['Idempotency-Key']).toBeUndefined();
    expect(first?.Authorization).toBe('Bearer access-token');
  });

  it('a 401 sends the app back to P0 without retrying', async () => {
    const { client, fetchFn, onUnauthorized } = setup([
      jsonResponse(401, { message: 'Unauthorized' }),
    ]);
    await expect(client.getActiveSession()).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('after the last retry fails, a write reports "No se pudo guardar"', async () => {
    const { client, fetchFn } = setup([
      jsonResponse(500, {}),
      jsonResponse(500, {}),
      jsonResponse(500, {}),
      jsonResponse(500, {}),
    ]);
    const error = await client
      .closeSession('s-1', {
        closingNote: 'nota',
        goalMet: true,
        closedLocalDay: '2026-11-27',
        completedMilestoneIds: [],
      })
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 500, code: 'SERVER', message: SAVE_FAILED_MESSAGE });
    expect(fetchFn).toHaveBeenCalledTimes(4);
  });
});
