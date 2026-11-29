// Progress business logic (U4: W18-W21, C4 as functional-spec.md changes it). Progress only reads
// (logical-components.md): the completed sessions come through SessionsInternal (C5), never from
// the table, and the plant and the grid are computed on every read (ADR-002, NFR2.19).
// `today` is the local day of the computer (C4); it is validated at the boundary (NFR1.23) and,
// when it is earlier than the last day with a closed session (the computer's clock moved back),
// that day is used instead, so no closed session is ever in the "future" (functional-spec.md).
import type { ProgressView } from '../domain/entities';
import { computeDays } from '../domain/progress/grid';
import { computePlant } from '../domain/progress/plant';
import { parseProgressQuery } from '../domain/progress/schemas';
import type { SessionsInternal } from '../repo/sessionsRepo';
import { validationError } from '../http/errors';
import type { Clock, ServiceResponse } from './types';

/**
 * Upper bound of the read: the whole history, including a session closed on a local day after
 * `today` (a clock that moved back), which then moves `today` forward instead of being lost.
 */
export const HISTORY_END_DAY = '9999-12-31';

export interface ProgressResult {
  response: ServiceResponse;
  /** NFR8.13: how many sessions the computation read, for the `progress.get` log line. */
  sessionsRead: number;
}

export interface ProgressService {
  getProgress(query: unknown): Promise<ProgressResult>;
}

export interface ProgressServiceDeps {
  sessions: SessionsInternal;
  clock: Clock;
}

export function createProgressService({ sessions, clock }: ProgressServiceDeps): ProgressService {
  return {
    async getProgress(query) {
      const parsed = parseProgressQuery(query, clock.now());
      if (!parsed.ok) throw validationError(parsed.fields);
      // Without fromDay: the plant needs the whole history (plan, point 1).
      const completed = await sessions.listCompletedSessions({ toDay: HISTORY_END_DAY });
      const lastDay = completed.reduce<string | null>(
        (latest, session) =>
          latest === null || session.closedLocalDay > latest ? session.closedLocalDay : latest,
        null,
      );
      const requested = parsed.data.today;
      const today = lastDay !== null && requested < lastDay ? lastDay : requested;
      const body: ProgressView = {
        plant: computePlant(completed, today),
        days: computeDays(completed, today),
      };
      return { response: { status: 200, body }, sessionsRead: completed.length };
    },
  };
}
