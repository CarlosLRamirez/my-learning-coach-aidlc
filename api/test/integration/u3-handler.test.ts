// U3 flows W13 to W17 through the Lambda handler against DynamoDB Local, and two tabs of the
// same session (BR10.4, BR10.5, BR11.4).
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { ApiEvent, ApiResult } from '../../src/http/router';
import { apiEvent, jsonBody } from '../unit/http/events';
import { TAB_A, TAB_B } from '../fixtures';
import { createTestTable, deleteTestTable } from './table';

const endpoint = inject('dynamoEndpoint');
let tableName: string;
let handler: (event: ApiEvent) => Promise<ApiResult>;

beforeAll(async () => {
  tableName = await createTestTable(endpoint);
  process.env.TABLE_NAME = tableName;
  process.env.DYNAMODB_ENDPOINT = endpoint;
  ({ handler } = await import('../../src/handler'));
});

afterAll(async () => {
  delete process.env.TABLE_NAME;
  delete process.env.DYNAMODB_ENDPOINT;
  await deleteTestTable(endpoint, tableName);
});

let keyCounter = 0;
const nextKey = () => `u3-flow-key-${++keyCounter}-0000`;
const write = (method: string, path: string, body?: unknown, key = nextKey()) =>
  apiEvent(method, path, { body, headers: { 'Idempotency-Key': key } });

type SessionBody = {
  sessionId: string;
  revision: number;
  ownerTabId?: string;
  notes: string;
  sourceName?: string;
  notesKept?: boolean;
  [field: string]: unknown;
};

const clock = (phase: string, cycle: number, remaining: number) => ({
  pomodoroPhase: phase,
  pomodoroCycle: cycle,
  phaseRemainingSeconds: remaining,
});

async function createGoal(withSource: boolean) {
  const created = await handler(
    write('POST', '/api/goals', {
      name: 'Certificación CKA',
      doneDefinition: 'Aprobar el examen',
      deadline: '2027-03-31',
      milestones: ['Lab de Services', 'Lab de Ingress'],
      confirmReplace: true,
    }),
  );
  const goal = jsonBody(created) as { goalId: string };
  if (!withSource) return { goalId: goal.goalId, sourceId: null };
  const withSourceGoal = jsonBody(
    await handler(
      write('POST', `/api/goals/${goal.goalId}/sources`, { name: 'Curso de KodeKloud' }),
    ),
  ) as { sources: { sourceId: string }[] };
  return { goalId: goal.goalId, sourceId: withSourceGoal.sources[0]!.sourceId };
}

async function save(sessionId: string, body: Record<string, unknown>, key = nextKey()) {
  const result = await handler(write('PATCH', `/api/sessions/${sessionId}`, body, key));
  return { status: result.statusCode, body: jsonBody(result) };
}

describe('U3 handler against DynamoDB Local', () => {
  it('runs W13 to W17: Pomodoro state, autosave, pause, replay, source name and discard', async () => {
    const { goalId, sourceId } = await createGoal(true);
    // W13: the session starts owned by this tab, on work 1 of 4 at 25:00, with its source.
    const started = jsonBody(
      await handler(
        write('POST', '/api/sessions', { todayGoal: 'Ingress con TLS', sourceId, tabId: TAB_A }),
      ),
    ) as SessionBody;
    expect(started).toMatchObject({
      ownerTabId: TAB_A,
      revision: 0,
      pomodoroPhase: 'work',
      phaseRemainingSeconds: 1500,
      sourceName: 'Curso de KodeKloud',
    });

    // W14: a phase change and the notes are saved; the same key again writes nothing.
    const key = nextKey();
    const first = await save(
      started.sessionId,
      {
        notes: 'Ingress',
        ...clock('break', 1, 300),
        workSecondsAccumulated: 1500,
        tabId: TAB_A,
        baseRevision: 0,
      },
      key,
    );
    expect(first).toMatchObject({ status: 200, body: { revision: 1, pomodoroPhase: 'break' } });
    const replay = await save(
      started.sessionId,
      {
        notes: 'Ingress',
        ...clock('break', 1, 300),
        workSecondsAccumulated: 1500,
        tabId: TAB_A,
        baseRevision: 0,
      },
      key,
    );
    expect(replay).toMatchObject({ status: 200, body: { revision: 1 } });

    // W13: pausing is a save like any other, and survives a reload (GET active).
    const paused = await save(started.sessionId, {
      notes: 'Ingress con cert-manager',
      ...clock('work', 2, 1200),
      workSecondsAccumulated: 1800,
      paused: true,
      pauseReason: 'user',
      tabId: TAB_A,
      baseRevision: 1,
    });
    expect(paused.body).toMatchObject({ revision: 2, paused: true, pauseReason: 'user' });
    const active = jsonBody(await handler(apiEvent('GET', '/api/sessions/active'))) as SessionBody;
    expect(active).toMatchObject({ paused: true, workSecondsAccumulated: 1800, revision: 2 });
    expect(active).not.toHaveProperty('lastSaveKey');

    // BR11.5: once the source is removed the session says "Fuente eliminada".
    await handler(write('DELETE', `/api/goals/${goalId}/sources/${sourceId}`));
    expect(jsonBody(await handler(apiEvent('GET', '/api/sessions/active')))).toMatchObject({
      sourceName: 'Fuente eliminada',
    });

    // W17: discard needs a token (NFR1.20), frees the session and is idempotent; nothing is
    // left as "where I left off" and later saves get SESSION_NOT_ACTIVE.
    const discardPath = `/api/sessions/${started.sessionId}/discard`;
    const unauthenticated = await handler(
      apiEvent('POST', discardPath, { sub: null, headers: { 'Idempotency-Key': nextKey() } }),
    );
    expect(unauthenticated.statusCode).toBe(401);
    const discardKey = nextKey();
    const discarded = await handler(write('POST', discardPath, undefined, discardKey));
    const again = await handler(write('POST', discardPath, undefined, discardKey));
    expect(discarded.statusCode).toBe(200);
    expect(jsonBody(again)).toEqual(jsonBody(discarded));
    expect(jsonBody(discarded)).toMatchObject({
      status: 'discarded',
      notes: 'Ingress con cert-manager',
    });
    expect((await handler(apiEvent('GET', '/api/sessions/active'))).statusCode).toBe(404);
    expect((await handler(apiEvent('GET', '/api/sessions/last-closing-note'))).statusCode).toBe(
      404,
    );
    const late = await save(started.sessionId, { notes: 'tarde', tabId: TAB_A, baseRevision: 2 });
    expect(late).toMatchObject({ status: 409, body: { error: { code: 'SESSION_NOT_ACTIVE' } } });
  });

  it('two tabs: the last one to take the session writes it, the other gets SESSION_TAKEN, and either can close it', async () => {
    await createGoal(false);
    const started = jsonBody(
      await handler(write('POST', '/api/sessions', { todayGoal: 'Storage', tabId: TAB_A })),
    ) as SessionBody;
    await save(started.sessionId, { notes: 'De A', tabId: TAB_A, baseRevision: 0 });

    // BR11.4: the second tab opens the same session and takes it over (BR10.5).
    const takenByB = await save(started.sessionId, {
      notes: 'De A',
      tabId: TAB_B,
      baseRevision: 1,
      takeOver: true,
      paused: true,
      pauseReason: 'resume',
    });
    expect(takenByB.body).toMatchObject({ ownerTabId: TAB_B, revision: 2, notesKept: false });

    // BR10.4: tab A's next save is rejected, with the owner and revision to show.
    const rejected = await save(started.sessionId, {
      notes: 'De A, más',
      tabId: TAB_A,
      baseRevision: 1,
    });
    expect(rejected).toMatchObject({
      status: 409,
      body: { error: { code: 'SESSION_TAKEN' }, session: { ownerTabId: TAB_B, revision: 2 } },
    });

    // "Usar aquí" in A with its old revision: A owns it again, but B's notes are kept.
    await save(started.sessionId, { notes: 'De B', tabId: TAB_B, baseRevision: 2 });
    const usedHere = await save(started.sessionId, {
      notes: 'De A, más',
      tabId: TAB_A,
      baseRevision: 1,
      takeOver: true,
    });
    expect(usedHere.body).toMatchObject({ ownerTabId: TAB_A, notes: 'De B', notesKept: true });
    expect(
      (await save(started.sessionId, { notes: 'x', tabId: TAB_B, baseRevision: 3 })).status,
    ).toBe(409);

    // Completing does not need to be the owner (an explicit decision of the user).
    const closed = await handler(
      write('POST', `/api/sessions/${started.sessionId}/close`, {
        closingNote: 'Mañana sigo con Storage',
        goalMet: true,
        closedLocalDay: '2026-11-27',
      }),
    );
    expect(closed.statusCode).toBe(200);
    expect(jsonBody(closed)).toMatchObject({ status: 'completed', notes: 'De B' });
    const afterClose = await save(started.sessionId, {
      notes: 'De A',
      tabId: TAB_A,
      baseRevision: 4,
    });
    expect(afterClose.body).toMatchObject({ error: { code: 'SESSION_NOT_ACTIVE' } });
  });
});
