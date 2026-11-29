// U2 routes through the real router and services, over the in-memory repositories.
import { beforeEach, describe, expect, it } from 'vitest';
import { createRouter } from '../../../src/http/router';
import { createGoalsService } from '../../../src/services/goalsService';
import { createSessionsService } from '../../../src/services/sessionsService';
import { createWaitlistService } from '../../../src/services/waitlistService';
import { createIdempotencyService } from '../../../src/services/idempotency';
import { ConditionFailedError, TransactionConflictError } from '../../../src/repo/db';
import { childId } from '../../../src/domain/ids';
import type { ActiveGoalAggregate } from '../../../src/domain/entities';
import { buildGoalWithProgress } from '../../fixtures';
import {
  fakeClock,
  fakeGoalsRepo,
  fakeIdempotencyRepo,
  fakeSessionsRepo,
  sequentialIds,
  sequentialUlids,
} from '../services/fakes';
import { apiEvent, jsonBody } from './events';

const logs: Record<string, unknown>[] = [];
let keyCounter = 0;

function setup(initial: ActiveGoalAggregate | null = buildGoalWithProgress(3, 1)) {
  const goalsRepo = fakeGoalsRepo(initial);
  const idempotencyRepo = fakeIdempotencyRepo();
  const clock = fakeClock();
  const deps = { goalsRepo, clock, newId: sequentialIds('goal'), newUlid: sequentialUlids() };
  const router = createRouter({
    goals: createGoalsService(deps),
    waitlist: createWaitlistService(deps),
    sessions: createSessionsService({
      sessionsRepo: fakeSessionsRepo(),
      goals: goalsRepo,
      clock,
      newId: sequentialIds('s'),
    }),
    idempotency: createIdempotencyService(idempotencyRepo, clock),
    logger: { request: (entry) => logs.push(entry) },
  });
  /** Calls the router and commits the idempotency items the fake repository received. */
  const call = async (event: ReturnType<typeof apiEvent>) => {
    const before = goalsRepo.writes.length;
    const result = await router(event);
    for (const items of goalsRepo.writes.slice(before))
      items.forEach((i) => idempotencyRepo.commit(i));
    return result;
  };
  return { call, goalsRepo, goalId: initial?.goal.goalId ?? 'none', initial };
}

const write = (method: string, path: string, body?: unknown, key?: string) =>
  apiEvent(method, path, {
    body,
    headers: { 'Idempotency-Key': key ?? `u2-router-key-${++keyCounter}` },
  });

function u2Routes(goalId: string, milestoneId: string, sourceId: string) {
  return [
    ['PATCH', `/api/goals/${goalId}`, { name: 'Nuevo nombre' }],
    ['POST', `/api/goals/${goalId}/milestones`, { title: 'Hito nuevo' }],
    ['PATCH', `/api/goals/${goalId}/milestones/${milestoneId}`, { completed: true }],
    ['PATCH', `/api/goals/${goalId}/milestones/${milestoneId}`, { title: 'Renombrado' }],
    ['DELETE', `/api/goals/${goalId}/milestones/${milestoneId}`, undefined],
    ['POST', `/api/goals/${goalId}/sources`, { name: 'Libro' }],
    ['DELETE', `/api/goals/${goalId}/sources/${sourceId}`, undefined],
    ['POST', `/api/goals/${goalId}/finish`, {}],
    ['POST', `/api/goals/${goalId}/activate`, { confirmReplace: true }],
    ['GET', '/api/goals', undefined],
    ['GET', '/api/waitlist', undefined],
    ['POST', '/api/waitlist', { title: 'Rust' }],
    ['DELETE', '/api/waitlist/01J00000000000000000000001', undefined],
    ['POST', '/api/waitlist/01J00000000000000000000001/activate', { confirmReplace: true }],
  ] as const;
}

beforeEach(() => {
  logs.length = 0;
});

describe('U2 router', () => {
  it('every new route without the sub claim answers 401 with no data and writes nothing (NFR1.13)', async () => {
    const { call, goalsRepo, goalId, initial } = setup();
    const milestoneId = initial!.milestones[0]!.milestoneId;
    for (const [method, path, body] of u2Routes(goalId, milestoneId, childId(goalId))) {
      const result = await call(apiEvent(method, path, { body, sub: null }));
      expect(result.statusCode, `${method} ${path}`).toBe(401);
      expect(Object.keys(jsonBody(result))).toEqual(['error']);
    }
    expect(goalsRepo.writes).toHaveLength(0);
  });

  it('an invalid body or a missing Idempotency-Key answers 400 before any logic (NFR1.14)', async () => {
    const { call, goalsRepo, goalId } = setup();
    const empty = await call(write('POST', `/api/goals/${goalId}/milestones`, { title: '  ' }));
    expect(empty.statusCode).toBe(400);
    expect(jsonBody(empty)).toMatchObject({ error: { fields: { title: 'Escribe el hito.' } } });
    const nothing = await call(write('PATCH', `/api/goals/${goalId}`, {}));
    expect(nothing.statusCode).toBe(400);
    const noKey = await call(apiEvent('POST', '/api/waitlist', { body: { title: 'Rust' } }));
    expect(jsonBody(noKey)).toMatchObject({
      error: { fields: { 'Idempotency-Key': expect.any(String) } },
    });
    expect(goalsRepo.writes).toHaveLength(0);
  });

  it('a business rule answers 409 with its code and is logged with it (NFR8.8)', async () => {
    const single = buildGoalWithProgress(1, 0);
    const { call, goalId } = setup(single);
    const result = await call(
      write('DELETE', `/api/goals/${goalId}/milestones/${single.milestones[0]!.milestoneId}`),
    );
    expect(result.statusCode).toBe(409);
    expect(jsonBody(result)).toEqual({
      error: { code: 'LAST_MILESTONE', message: 'La meta necesita al menos un hito' },
    });
    expect(logs.at(-1)).toMatchObject({
      operation: 'milestones.remove',
      status: 409,
      errorCode: 'LAST_MILESTONE',
    });
  });

  it('a milestone or source of another goal in the route answers 404 and changes nothing (NFR1.15)', async () => {
    const { call, goalsRepo, goalId } = setup();
    const foreign = childId('11111111-2222-4333-8444-555555555555');
    const milestone = await call(
      write('PATCH', `/api/goals/${goalId}/milestones/${foreign}`, { completed: true }),
    );
    const source = await call(write('DELETE', `/api/goals/${goalId}/sources/${foreign}`));
    expect(milestone.statusCode).toBe(404);
    expect(jsonBody(milestone)).toMatchObject({ error: { code: 'MILESTONE_NOT_FOUND' } });
    expect(source.statusCode).toBe(404);
    expect(goalsRepo.writes).toHaveLength(0);
  });

  it('logs the operation names of observability-design.md and nothing else (NFR8.7)', async () => {
    const { call, goalId, initial } = setup();
    const milestoneId = initial!.milestones[0]!.milestoneId;
    for (const [method, path, body] of u2Routes(goalId, milestoneId, childId(goalId))) {
      await call(method === 'GET' ? apiEvent(method, path) : write(method, path, body));
    }
    expect(logs.map((entry) => entry.operation)).toEqual([
      'goals.update',
      'milestones.add',
      'milestones.toggle',
      'milestones.rename',
      'milestones.remove',
      'sources.add',
      'sources.remove',
      'goals.finish',
      'goals.activate',
      'goals.listByStatus',
      'waitlist.list',
      'waitlist.add',
      'waitlist.remove',
      'waitlist.activate',
    ]);
    expect(JSON.stringify(logs)).not.toContain('Nuevo nombre');
  });

  it('repeating activate with the same key returns the same answer and changes the goal once (NFR2.11)', async () => {
    const { call, goalsRepo, goalId } = setup();
    await call(
      write('POST', '/api/goals', {
        name: 'Otra meta',
        doneDefinition: 'Terminarla',
        deadline: '2027-06-30',
        milestones: ['Uno'],
        confirmReplace: true,
      }),
    );
    const writesBefore = goalsRepo.writes.length;
    const event = () =>
      write('POST', `/api/goals/${goalId}/activate`, { confirmReplace: true }, 'activate-key-001');

    const first = await call(event());
    const second = await call(event());
    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    expect(jsonBody(second)).toEqual(jsonBody(first));
    expect(goalsRepo.writes.length - writesBefore).toBe(1);
  });

  it('a waiting or finished goal answers 409 GOAL_NOT_EDITABLE; GET /api/goals needs a status (BR8.3)', async () => {
    const waiting = setup(buildGoalWithProgress(2, 1, { status: 'waiting' }));
    const paused = await waiting.call(
      write('POST', `/api/goals/${waiting.goalId}/sources`, { name: 'x' }),
    );
    expect(jsonBody(paused)).toMatchObject({ error: { code: 'GOAL_NOT_EDITABLE' } });
    expect((await waiting.call(apiEvent('GET', '/api/goals'))).statusCode).toBe(400);

    const finished = setup(buildGoalWithProgress(2, 2, { status: 'finished' }));
    const result = await finished.call(
      write('PATCH', `/api/goals/${finished.goalId}`, { name: 'x' }),
    );
    expect(result.statusCode).toBe(409);
    expect(jsonBody(result)).toMatchObject({ error: { code: 'GOAL_NOT_EDITABLE' } });
  });

  it('a rule rejected inside the transaction is a 409, a lasting conflict too; never a 5xx (NFR8.9)', async () => {
    const ready = setup(buildGoalWithProgress(2, 2));
    ready.goalsRepo.finishGoal = async () => {
      throw new ConditionFailedError('ACTIVE_SESSION');
    };
    const busy = await ready.call(write('POST', `/api/goals/${ready.goalId}/finish`, {}));
    expect(busy.statusCode).toBe(409);
    expect(jsonBody(busy)).toMatchObject({ error: { code: 'ACTIVE_SESSION' } });

    ready.goalsRepo.updateGoal = async () => {
      throw new TransactionConflictError('conflict');
    };
    const raced = await ready.call(write('PATCH', `/api/goals/${ready.goalId}`, { name: 'x' }));
    expect(raced.statusCode).toBe(409);
    expect(jsonBody(raced)).toMatchObject({ error: { code: 'CONFLICT' } });
    expect(logs.map((entry) => entry.status)).toEqual([409, 409]);
  });
});
