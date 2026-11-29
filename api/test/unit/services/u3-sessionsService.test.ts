import { describe, expect, it } from 'vitest';
import {
  AUTOSAVE_CONFLICT_MESSAGES,
  createSessionsService,
} from '../../../src/services/sessionsService';
import { AppError } from '../../../src/http/errors';
import type { SessionView } from '../../../src/domain/entities';
import { DELETED_SOURCE_NAME } from '../../../src/repo/sessionsRepo';
import { TAB_A, TAB_B, buildGoal, buildSource } from '../../fixtures';
import { fakeClock, fakeGoalsRepo, fakeSessionsRepo, sequentialIds } from './fakes';

function setup() {
  const aggregate = buildGoal();
  const source = buildSource(aggregate.goal.goalId);
  aggregate.sources.push(source);
  const goals = fakeGoalsRepo(aggregate);
  const sessionsRepo = fakeSessionsRepo();
  const clock = fakeClock();
  const service = createSessionsService({ sessionsRepo, goals, clock, newId: sequentialIds('s') });
  return { service, sessionsRepo, goals, clock, goalId: aggregate.goal.goalId, source };
}

async function rejection(promise: Promise<unknown>): Promise<AppError> {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(AppError);
  return error as AppError;
}

let keyCounter = 0;
const nextKey = () => `save-key-${++keyCounter}`;

/** A full autosave body of the running work phase of cycle 1. */
const saveBody = (
  tabId: string,
  baseRevision: number,
  overrides: Record<string, unknown> = {},
) => ({
  notes: 'Ingress con TLS',
  pomodoroPhase: 'work',
  pomodoroCycle: 1,
  phaseRemainingSeconds: 900,
  workSecondsAccumulated: 600,
  paused: false,
  clientUpdatedAt: '2026-11-27T15:10:00.000Z',
  tabId,
  baseRevision,
  ...overrides,
});

async function startOwned(service: ReturnType<typeof setup>['service'], tabId = TAB_A) {
  return (await service.startSession({ todayGoal: 'Estudiar', tabId })).body as SessionView;
}

describe('sessionsService (U3)', () => {
  it('starts owned by the tab, at revision 0, on work 1 of 4 at 25:00, with the source name and no lastSaveKey (NFR2.15, BR11.5)', async () => {
    const { service, source } = setup();
    const response = await service.startSession({
      todayGoal: 'Estudiar',
      sourceId: source.sourceId,
      tabId: TAB_A,
    });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      ownerTabId: TAB_A,
      revision: 0,
      pomodoroPhase: 'work',
      pomodoroCycle: 1,
      phaseRemainingSeconds: 1500,
      paused: false,
      sourceName: source.name,
    });
    expect(response.body).not.toHaveProperty('lastSaveKey');
  });

  it('an autosave of the owner tab raises the revision and keeps the work time from going down (BR10.1, BR9.5)', async () => {
    const { service } = setup();
    const started = await startOwned(service);
    const first = await service.autosave(started.sessionId, saveBody(TAB_A, 0), nextKey());
    const second = await service.autosave(
      started.sessionId,
      saveBody(TAB_A, 1, { workSecondsAccumulated: 30, paused: true, pauseReason: 'user' }),
      nextKey(),
    );

    expect(first).toMatchObject({ status: 200, body: { revision: 1, notes: 'Ingress con TLS' } });
    expect(second.body).toMatchObject({
      revision: 2,
      workSecondsAccumulated: 600,
      paused: true,
      pauseReason: 'user',
    });
    expect(second.body).not.toHaveProperty('lastSaveKey');
  });

  it('another tab gets 409 SESSION_TAKEN with the owner and revision in the body (BR10.4, NFR2.13)', async () => {
    const { service } = setup();
    const started = await startOwned(service);
    const error = await rejection(
      service.autosave(started.sessionId, saveBody(TAB_B, 0), nextKey()),
    );
    expect(error.status).toBe(409);
    expect(error.code).toBe('SESSION_TAKEN');
    expect(error.message).toBe(AUTOSAVE_CONFLICT_MESSAGES.SESSION_TAKEN);
    expect(error.toBody().session).toMatchObject({ ownerTabId: TAB_A, revision: 0 });
  });

  it('the owner with an old revision gets 409 REVISION_STALE with the current revision', async () => {
    const { service } = setup();
    const started = await startOwned(service);
    await service.autosave(started.sessionId, saveBody(TAB_A, 0), nextKey());
    const error = await rejection(
      service.autosave(started.sessionId, saveBody(TAB_A, 0), nextKey()),
    );
    expect(error.code).toBe('REVISION_STALE');
    expect(error.toBody().session).toMatchObject({ revision: 1 });
  });

  it('a take-over makes the tab the owner and says whether its notes were kept aside (BR10.5)', async () => {
    const { service } = setup();
    const started = await startOwned(service);
    await service.autosave(started.sessionId, saveBody(TAB_A, 0, { notes: 'De A' }), nextKey());

    const fresh = await service.autosave(
      started.sessionId,
      saveBody(TAB_B, 1, { notes: 'De B', takeOver: true }),
      nextKey(),
    );
    expect(fresh.body).toMatchObject({
      ownerTabId: TAB_B,
      revision: 2,
      notes: 'De B',
      notesKept: false,
    });

    const stale = await service.autosave(
      started.sessionId,
      saveBody(TAB_A, 1, { notes: 'Vieja de A', takeOver: true }),
      nextKey(),
    );
    expect(stale.body).toMatchObject({
      ownerTabId: TAB_A,
      revision: 3,
      notes: 'De B',
      notesKept: true,
    });
  });

  it('refuses invalid Pomodoro values with 400 and an unknown session with 404, saving nothing', async () => {
    const { service, sessionsRepo } = setup();
    const started = await startOwned(service);
    const invalid = await rejection(
      service.autosave(
        started.sessionId,
        saveBody(TAB_A, 0, { pomodoroPhase: 'longBreak', pomodoroCycle: 1 }),
        nextKey(),
      ),
    );
    expect(invalid.status).toBe(400);
    expect(Object.keys(invalid.fields ?? {})).toEqual(['phaseRemainingSeconds']);
    const missing = await rejection(service.autosave('nope', saveBody(TAB_A, 0), nextKey()));
    expect(missing.status).toBe(404);
    expect(sessionsRepo.all()[0]?.revision).toBe(0);
  });

  it('any tab can discard; afterwards there is no active session, no closing note and saves get SESSION_NOT_ACTIVE (BR12.2)', async () => {
    const { service, clock } = setup();
    const started = await startOwned(service, TAB_A);
    clock.advance(60_000);

    const discarded = await service.discard(started.sessionId);
    expect(discarded).toMatchObject({
      status: 200,
      body: { status: 'discarded', discardedAt: '2026-11-27T15:01:00.000Z' },
    });
    expect((await rejection(service.getActiveSession())).status).toBe(404);
    expect((await rejection(service.getLastClosingNote())).code).toBe('NO_CLOSED_SESSIONS');
    expect((await rejection(service.discard(started.sessionId))).code).toBe('SESSION_NOT_ACTIVE');
    const late = await rejection(
      service.autosave(started.sessionId, saveBody(TAB_A, 0), nextKey()),
    );
    expect(late.code).toBe('SESSION_NOT_ACTIVE');
    expect(late.toBody().session).toMatchObject({ status: 'discarded' });
  });

  it('closing works from a tab that is not the owner, and the active session reads "Fuente eliminada" once its source is gone', async () => {
    const { service, goals, goalId, source } = setup();
    const started = (
      await service.startSession({ todayGoal: 'Estudiar', sourceId: source.sourceId, tabId: TAB_A })
    ).body as SessionView;
    await goals.removeSource(goalId, source.sourceId);
    expect((await service.getActiveSession()).body).toMatchObject({
      sourceName: DELETED_SOURCE_NAME,
    });

    const closed = await service.closeSession(started.sessionId, {
      closingNote: 'Mañana sigo',
      goalMet: true,
      closedLocalDay: '2026-11-27',
    });
    expect(closed.body).toMatchObject({ status: 'completed', ownerTabId: TAB_A });
  });
});
