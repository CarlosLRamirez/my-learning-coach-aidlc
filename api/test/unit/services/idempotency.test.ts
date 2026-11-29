import { describe, expect, it, vi } from 'vitest';
import { createIdempotencyService, hashBody } from '../../../src/services/idempotency';
import { AppError } from '../../../src/http/errors';
import { IDEMPOTENCY_TTL_SECONDS } from '../../../src/repo/idempotencyRepo';
import type { IdempotencyItemBuilder } from '../../../src/services/types';
import { fakeClock, fakeIdempotencyRepo } from './fakes';

const ROUTE = 'POST /api/sessions';

function setup() {
  const repo = fakeIdempotencyRepo();
  const clock = fakeClock();
  const service = createIdempotencyService(repo, clock);
  let writes = 0;
  // A write that "commits" its idempotency item together with its own effect.
  const write = vi.fn(async (builder: IdempotencyItemBuilder) => {
    writes += 1;
    const response = { status: 201, body: { sessionId: `s-${writes}` } };
    repo.commit(builder(response));
    return response;
  });
  return { service, repo, clock, write, writes: () => writes };
}

describe('idempotency service', () => {
  it('with the same key and the same body, returns the stored response without writing again', async () => {
    const { service, write, writes } = setup();
    const first = await service.execute('k1', ROUTE, { todayGoal: 'Estudiar' }, write);
    const second = await service.execute('k1', ROUTE, { todayGoal: 'Estudiar' }, write);
    expect(second).toEqual(first);
    expect(writes()).toBe(1);
  });

  it('with the same key and another body, answers 409', async () => {
    const { service, write, writes } = setup();
    await service.execute('k1', ROUTE, { todayGoal: 'Estudiar' }, write);
    const error = await service
      .execute('k1', ROUTE, { todayGoal: 'Otra cosa' }, write)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).status).toBe(409);
    expect(writes()).toBe(1);
  });

  it('with a new key, runs the write and stores its response', async () => {
    const { service, repo, write } = setup();
    const response = await service.execute('k-new', ROUTE, { todayGoal: 'Estudiar' }, write);
    expect(response).toEqual({ status: 201, body: { sessionId: 's-1' } });
    expect(repo.records.get('k-new')).toMatchObject({ route: ROUTE, response });
  });

  it('treats an expired key as a new one', async () => {
    const { service, clock, write, writes } = setup();
    await service.execute('k1', ROUTE, { todayGoal: 'Estudiar' }, write);
    clock.advance((IDEMPOTENCY_TTL_SECONDS + 1) * 1000);
    const again = await service.execute('k1', ROUTE, { todayGoal: 'Estudiar' }, write);
    expect(again.body).toEqual({ sessionId: 's-2' });
    expect(writes()).toBe(2);
  });

  it('computes a stable hash regardless of field order', () => {
    const a = hashBody({
      closingNote: 'nota',
      goalMet: true,
      nested: { b: 1, a: [1, { y: 2, x: 1 }] },
    });
    const b = hashBody({
      nested: { a: [1, { x: 1, y: 2 }], b: 1 },
      goalMet: true,
      closingNote: 'nota',
    });
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(hashBody({ goalMet: true })).not.toBe(hashBody({ goalMet: false }));
  });
});
