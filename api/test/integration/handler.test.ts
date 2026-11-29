import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { ApiEvent, ApiResult } from '../../src/http/router';
import { apiEvent, jsonBody } from '../unit/http/events';
import { createTestTable, deleteTestTable } from './table';

const endpoint = inject('dynamoEndpoint');
let tableName: string;
let handler: (event: ApiEvent) => Promise<ApiResult>;

beforeAll(async () => {
  tableName = await createTestTable(endpoint);
  // handler.ts reads its configuration from the environment when it loads.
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
const write = (method: string, path: string, body: unknown) =>
  apiEvent(method, path, { body, headers: { 'Idempotency-Key': `flow-key-${++keyCounter}-0000` } });

describe('Lambda handler against DynamoDB Local', () => {
  it('runs W2 to W6: create the goal, see Inicio, start, take notes, close and see the note', async () => {
    // W2/W3: first time, no goal and no closed sessions.
    expect((await handler(apiEvent('GET', '/api/goals/active'))).statusCode).toBe(404);
    expect((await handler(apiEvent('GET', '/api/sessions/last-closing-note'))).statusCode).toBe(
      404,
    );
    expect(jsonBody(await handler(apiEvent('GET', '/api/me')))).toEqual({
      userId: 'user-sub-1',
      username: 'testuser',
    });

    const created = await handler(
      write('POST', '/api/goals', {
        name: 'Certificación CKA',
        doneDefinition: 'Aprobar el examen',
        deadline: '2027-03-31',
        milestones: ['Lab de Services', 'Lab de Ingress', 'Lab de Storage', 'Simulacro'],
      }),
    );
    expect(created.statusCode).toBe(201);
    const goal = await handler(apiEvent('GET', '/api/goals/active'));
    expect(jsonBody(goal)).toMatchObject({
      name: 'Certificación CKA',
      progress: { completed: 0, total: 4, percent: 0 },
    });

    // W4: start a session; a second start answers 409 with the same session.
    const started = await handler(
      write('POST', '/api/sessions', { todayGoal: 'Terminar el lab de Ingress', sourceId: null }),
    );
    expect(started.statusCode).toBe(201);
    const session = jsonBody(started) as { sessionId: string };
    const again = await handler(write('POST', '/api/sessions', { todayGoal: 'Otra' }));
    expect(again.statusCode).toBe(409);
    expect(jsonBody(again)).toMatchObject({ session: { sessionId: session.sessionId } });

    // W5: notes saved. Since U3 (NFR9.5) every PATCH names its tab and the revision it knows;
    // this session was started without a tab, so the first save takes it over (BR10.5).
    const saved = await handler(
      write('PATCH', `/api/sessions/${session.sessionId}`, {
        notes: 'Ingress con TLS',
        workSecondsAccumulated: 3000,
        clientUpdatedAt: new Date().toISOString(),
        tabId: '5f0c8a52-1d3b-4e7a-9c21-7b8e6d4f3a10',
        baseRevision: 0,
        takeOver: true,
      }),
    );
    expect(saved.statusCode).toBe(200);

    // W6: close; the same request again does not duplicate anything.
    const closeEvent = apiEvent('POST', `/api/sessions/${session.sessionId}/close`, {
      body: { closingNote: 'Mañana sigo con Storage', goalMet: true, closedLocalDay: '2026-11-27' },
      headers: { 'Idempotency-Key': 'flow-close-key-0001' },
    });
    const closed = await handler(closeEvent);
    const repeated = await handler(closeEvent);
    expect(closed.statusCode).toBe(200);
    expect(jsonBody(repeated)).toEqual(jsonBody(closed));
    expect(jsonBody(closed)).toMatchObject({
      status: 'completed',
      notes: 'Ingress con TLS',
      workSecondsAccumulated: 3000,
    });

    expect((await handler(apiEvent('GET', '/api/sessions/active'))).statusCode).toBe(404);
    expect(
      jsonBody(await handler(apiEvent('GET', '/api/sessions/last-closing-note'))),
    ).toMatchObject({
      closingNote: 'Mañana sigo con Storage',
    });

    // ---- U2: W7 to W12 through the same handler. ----
    type GoalBody = {
      goalId: string;
      milestones: { milestoneId: string; completed: boolean }[];
      sources: { sourceId: string; name: string }[];
      progress: { completed: number; total: number; percent: number };
      readyToStudy: boolean;
    };
    const goalId = (jsonBody(created) as GoalBody).goalId;
    const activeGoal = async () =>
      jsonBody(await handler(apiEvent('GET', '/api/goals/active'))) as GoalBody;

    // W7: edit the goal, add a milestone at the end and mark one.
    expect(
      (await handler(write('PATCH', `/api/goals/${goalId}`, { name: 'CKA 2027' }))).statusCode,
    ).toBe(200);
    expect(
      (await handler(write('POST', `/api/goals/${goalId}/milestones`, { title: 'Repaso' })))
        .statusCode,
    ).toBe(201);
    const [first, second, third, fourth, fifth] = (await activeGoal()).milestones;
    await handler(
      write('PATCH', `/api/goals/${goalId}/milestones/${first!.milestoneId}`, { completed: true }),
    );
    expect((await activeGoal()).progress).toEqual({ completed: 1, total: 5, percent: 20 });

    // W11: a source of the goal goes to the session; W12: the close marks a milestone.
    const withSource = jsonBody(
      await handler(write('POST', `/api/goals/${goalId}/sources`, { name: 'Curso de KodeKloud' })),
    ) as GoalBody;
    const sourceId = withSource.sources[0]!.sourceId;
    const secondSession = jsonBody(
      await handler(write('POST', '/api/sessions', { todayGoal: 'Storage', sourceId })),
    ) as { sessionId: string; sourceId: string };
    expect(secondSession.sourceId).toBe(sourceId);
    const closedWithMilestone = await handler(
      write('POST', `/api/sessions/${secondSession.sessionId}/close`, {
        closingNote: 'Storage listo',
        goalMet: true,
        closedLocalDay: '2026-11-28',
        completedMilestoneIds: [second!.milestoneId],
      }),
    );
    expect(closedWithMilestone.statusCode).toBe(200);
    expect((await activeGoal()).progress).toEqual({ completed: 2, total: 5, percent: 40 });

    // W8: finishing with pending milestones answers 409; with all done the goal is finished.
    const early = await handler(write('POST', `/api/goals/${goalId}/finish`, {}));
    expect(jsonBody(early)).toMatchObject({ error: { code: 'MILESTONES_PENDING' } });
    for (const milestone of [third, fourth, fifth]) {
      await handler(
        write('PATCH', `/api/goals/${goalId}/milestones/${milestone!.milestoneId}`, {
          completed: true,
        }),
      );
    }
    expect((await handler(write('POST', `/api/goals/${goalId}/finish`, {}))).statusCode).toBe(200);
    expect((await handler(apiEvent('GET', '/api/goals/active'))).statusCode).toBe(404);
    const finishedList = await handler(
      apiEvent('GET', '/api/goals', { query: { status: 'finished' } }),
    );
    expect(jsonBody(finishedList)).toMatchObject({ goals: [{ goalId, name: 'CKA 2027' }] });

    // W9: the waitlist; W10: activating an interest makes a goal that is not ready yet.
    const interest = jsonBody(
      await handler(write('POST', '/api/waitlist', { title: 'Aprender Rust' })),
    ) as { interestId: string };
    const fromInterest = jsonBody(
      await handler(write('POST', `/api/waitlist/${interest.interestId}/activate`, {})),
    ) as GoalBody;
    expect(fromInterest).toMatchObject({ readyToStudy: false, milestones: [] });
    const notReady = await handler(write('POST', '/api/sessions', { todayGoal: 'Rust' }));
    expect(jsonBody(notReady)).toMatchObject({ error: { code: 'GOAL_NOT_READY' } });

    // Creating another goal with confirmReplace moves the interest goal to the waitlist.
    const replaced = await handler(
      write('POST', '/api/goals', {
        name: 'Go concurrente',
        doneDefinition: 'Un proyecto con goroutines',
        deadline: '2027-09-30',
        milestones: ['Canales'],
        confirmReplace: true,
      }),
    );
    expect(replaced.statusCode).toBe(201);
    const waitlist = jsonBody(await handler(apiEvent('GET', '/api/waitlist'))) as {
      items: { kind: string; goalId?: string }[];
    };
    expect(waitlist.items).toEqual([
      expect.objectContaining({ kind: 'goal', goalId: fromInterest.goalId }),
    ]);
    const back = await handler(
      write('POST', `/api/goals/${fromInterest.goalId}/activate`, { confirmReplace: true }),
    );
    expect(jsonBody(back)).toMatchObject({ goalId: fromInterest.goalId, status: 'active' });
  });
});
