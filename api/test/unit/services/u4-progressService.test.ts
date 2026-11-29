// U4 Progress service (W18-W21, NFR1.23, NFR2.19): reads only through C5, validates `today`
// against the server's UTC day, moves `today` forward when a session was closed later, and
// answers the shape of C4 as functional-spec.md changes it.
import { describe, expect, it, vi } from 'vitest';
import type { ProgressView } from '../../../src/domain/entities';
import { AppError } from '../../../src/http/errors';
import { InfrastructureError } from '../../../src/repo/db';
import type { SessionsInternal } from '../../../src/repo/sessionsRepo';
import { HISTORY_END_DAY, createProgressService } from '../../../src/services/progressService';
import { buildSessionHistory, completedOf, type HistoryEntry } from '../../fixtures';
import { fakeClock } from './fakes';

// 2026-11-27T15:00:00Z: the server's UTC day is the 27th.
function serviceWith(entries: HistoryEntry[]) {
  const sessions: SessionsInternal = {
    listCompletedSessions: vi.fn(async () => completedOf(buildSessionHistory(entries))),
  };
  return { sessions, service: createProgressService({ sessions, clock: fakeClock() }) };
}

const bodyOf = (result: { response: { body: unknown } }) => result.response.body as ProgressView;

describe('progressService.getProgress', () => {
  it('answers the plant and the 21 days of three Monday-to-Sunday weeks (C4, BR14.1)', async () => {
    const { service, sessions } = serviceWith([
      { day: '2026-11-25', goalMet: true },
      { day: '2026-11-26', goalMet: true },
      { day: '2026-11-27', goalMet: false },
    ]);
    const result = await service.getProgress({ today: '2026-11-27' });
    const body = bodyOf(result);

    expect(result.response.status).toBe(200);
    expect(body.plant).toEqual({
      level: 3,
      levelName: 'plantaPequena',
      state: 'alive',
      lastEvent: 'kept',
    });
    expect(body.days).toHaveLength(21);
    expect(body.days[0]?.date).toBe('2026-11-09');
    expect(body.days.filter((day) => day.studied).map((day) => day.date)).toEqual([
      '2026-11-25',
      '2026-11-26',
      '2026-11-27',
    ]);
    expect(result.sessionsRead).toBe(3);
    // The whole history, without fromDay (plan, point 1).
    expect(sessions.listCompletedSessions).toHaveBeenCalledWith({ toDay: HISTORY_END_DAY });
  });

  it('without sessions: a level 1 seed, alive, and an empty grid (BR13.1)', async () => {
    const { service } = serviceWith([]);
    const result = await service.getProgress({ today: '2026-11-28' });
    expect(bodyOf(result).plant).toEqual({ level: 1, levelName: 'semilla', state: 'alive' });
    expect(bodyOf(result).days.some((day) => day.studied)).toBe(false);
    expect(result.sessionsRead).toBe(0);
  });

  it('a `today` that is not a real YYYY-MM-DD date answers 400 before any read (NFR1.23)', async () => {
    const { service, sessions } = serviceWith([]);
    for (const query of [{ today: '2026-02-30' }, { today: '27/11/2026' }, {}, null]) {
      const error = await service.getProgress(query).catch((failure: unknown) => failure);
      expect(error).toBeInstanceOf(AppError);
      expect(error).toMatchObject({ status: 400, fields: { today: 'El día local no es válido.' } });
    }
    expect(sessions.listCompletedSessions).not.toHaveBeenCalled();
  });

  it('a `today` more than 2 days away from the server UTC day answers 400 (NFR1.23)', async () => {
    const { service } = serviceWith([]);
    await expect(service.getProgress({ today: '2026-11-25' })).resolves.toBeDefined();
    await expect(service.getProgress({ today: '2026-11-29' })).resolves.toBeDefined();
    await expect(service.getProgress({ today: '2026-11-24' })).rejects.toMatchObject({
      status: 400,
    });
    await expect(service.getProgress({ today: '2026-11-30' })).rejects.toMatchObject({
      status: 400,
    });
  });

  it('a `today` earlier than the last closed day is moved to that day (functional-spec.md)', async () => {
    const { service } = serviceWith([{ day: '2026-11-26' }, { day: '2026-11-28' }]);
    const body = bodyOf(await service.getProgress({ today: '2026-11-26' }));
    const today = body.days.find((day) => day.isToday);
    expect(today?.date).toBe('2026-11-28');
    expect(body.days.filter((day) => day.isFuture && day.studied)).toEqual([]);
    expect(body.days.find((day) => day.date === '2026-11-28')?.studied).toBe(true);
  });

  it('a failing read reaches the caller as it is (500 at the router), never an empty plant', async () => {
    const sessions: SessionsInternal = {
      listCompletedSessions: vi.fn(async () => {
        throw new InfrastructureError('DynamoDB request failed');
      }),
    };
    const service = createProgressService({ sessions, clock: fakeClock() });
    await expect(service.getProgress({ today: '2026-11-27' })).rejects.toBeInstanceOf(
      InfrastructureError,
    );
  });
});
