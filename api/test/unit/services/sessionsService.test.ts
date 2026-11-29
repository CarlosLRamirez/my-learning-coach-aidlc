import { describe, expect, it } from 'vitest';
import { createSessionsService, MESSAGES } from '../../../src/services/sessionsService';
import { AppError } from '../../../src/http/errors';
import type { StudySession } from '../../../src/domain/entities';
import { buildGoal } from '../../fixtures';
import { fakeClock, fakeGoalsRepo, fakeSessionsRepo, sequentialIds } from './fakes';

function setup({ withGoal = true } = {}) {
  const goals = fakeGoalsRepo(withGoal ? buildGoal() : null);
  const sessionsRepo = fakeSessionsRepo();
  const clock = fakeClock();
  const service = createSessionsService({ sessionsRepo, goals, clock, newId: sequentialIds('s') });
  return { service, sessionsRepo, clock };
}

async function rejection(promise: Promise<unknown>): Promise<AppError> {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(AppError);
  return error as AppError;
}

const closeBody = {
  closingNote: 'Mañana sigo con Ingress',
  goalMet: true,
  closedLocalDay: '2026-11-27',
};

describe('sessionsService', () => {
  it('starts a session with today goal and no source (BR3.1, BR3.2)', async () => {
    const { service } = setup();
    const response = await service.startSession({ todayGoal: ' Terminar el lab ' });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      sessionId: 's-1',
      todayGoal: 'Terminar el lab',
      sourceId: null,
      status: 'active',
      notes: '',
      workSecondsAccumulated: 0,
      startedAt: '2026-11-27T15:00:00.000Z',
    });
  });

  it('refuses to start without today goal (400)', async () => {
    const { service, sessionsRepo } = setup();
    const error = await rejection(service.startSession({ todayGoal: '   ' }));
    expect(error.status).toBe(400);
    expect(error.fields).toEqual({ todayGoal: 'Escribe la meta de hoy para empezar.' });
    expect(sessionsRepo.all()).toHaveLength(0);
  });

  it('answers 409 with the existing session when one is already active (BR3.3)', async () => {
    const { service } = setup();
    const first = await service.startSession({ todayGoal: 'Primera' });
    const error = await rejection(service.startSession({ todayGoal: 'Segunda' }));
    expect(error.status).toBe(409);
    expect(error.code).toBe('SESSION_ALREADY_ACTIVE');
    expect(error.toBody().session).toEqual(first.body);
  });

  it('answers 409 when there is no active goal', async () => {
    const { service } = setup({ withGoal: false });
    const error = await rejection(service.startSession({ todayGoal: 'Estudiar' }));
    expect(error.status).toBe(409);
    expect(error.message).toBe(MESSAGES.noActiveGoal);
  });

  it('saves notes and the work time of the active session (BR3.8, BR3.4)', async () => {
    const { service } = setup();
    const started = (await service.startSession({ todayGoal: 'Estudiar' })).body as StudySession;
    const response = await service.saveNotes(started.sessionId, {
      notes: 'Apuntes del lab',
      workSecondsAccumulated: 1500,
      clientUpdatedAt: '2026-11-27T15:25:00.000Z',
    });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ notes: 'Apuntes del lab', workSecondsAccumulated: 1500 });

    const missing = await rejection(service.saveNotes('nope', { notes: 'x' }));
    expect(missing.status).toBe(404);
  });

  it('closes a valid session with note, answer and local day (BR3.5, BR3.6, BR3.9)', async () => {
    const { service, clock } = setup();
    const started = (await service.startSession({ todayGoal: 'Estudiar' })).body as StudySession;
    await service.saveNotes(started.sessionId, { notes: 'n', workSecondsAccumulated: 3000 });
    clock.advance(50 * 60 * 1000);

    const response = await service.closeSession(started.sessionId, closeBody);
    expect(response).toEqual({
      status: 200,
      body: expect.objectContaining({
        status: 'completed',
        closingNote: closeBody.closingNote,
        goalMet: true,
        closedLocalDay: '2026-11-27',
        closedAt: '2026-11-27T15:50:00.000Z',
        workSecondsAccumulated: 3000,
      }),
    });
    await expect(service.getLastClosingNote()).resolves.toEqual({
      status: 200,
      body: { closingNote: closeBody.closingNote, closedAt: '2026-11-27T15:50:00.000Z' },
    });
  });

  it('refuses to close with a short note or without the yes/no answer (400)', async () => {
    const { service } = setup();
    const started = (await service.startSession({ todayGoal: 'Estudiar' })).body as StudySession;

    const shortNote = await rejection(
      service.closeSession(started.sessionId, { ...closeBody, closingNote: 'ab' }),
    );
    expect(shortNote.status).toBe(400);
    expect(shortNote.fields).toEqual({
      closingNote: 'Escribe al menos una línea para cerrar la sesión.',
    });

    const { goalMet: _omitted, ...withoutAnswer } = closeBody;
    const noAnswer = await rejection(service.closeSession(started.sessionId, withoutAnswer));
    expect(Object.keys(noAnswer.fields ?? {})).toEqual(['goalMet']);
    expect((await service.getActiveSession()).body).toMatchObject({ status: 'active' });
  });

  it('returns the same closed session when closing twice (BR3.7)', async () => {
    const { service, sessionsRepo } = setup();
    const started = (await service.startSession({ todayGoal: 'Estudiar' })).body as StudySession;
    const first = await service.closeSession(started.sessionId, closeBody);
    const second = await service.closeSession(started.sessionId, { ...closeBody, goalMet: false });

    expect(second).toEqual(first);
    expect(sessionsRepo.all()).toHaveLength(1);
  });
});
