// Input checks of U4 at the API boundary (NFR1.23): `today` of GET /api/progress must be a real
// `YYYY-MM-DD` date at most 2 days away from the server's UTC day, forwards or backwards; the
// `goalId` of GET /api/goals/{goalId} has the id format of U2. Messages are shown to the user.
import { z } from 'zod';
import { isCalendarDate, parseBody, type ParseResult } from '../schemas';
import { daysBetween, utcDay } from './days';

/** NFR1.23: how far `today` may be from the server's UTC day. */
export const MAX_TODAY_SKEW_DAYS = 2;

export const TODAY_INVALID = 'El día local no es válido.';
export const GOAL_ID_INVALID = 'Identificador inválido.';

const GOAL_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** The query of GET /api/progress, checked against the server's UTC day at `nowMs`. */
export function progressQuerySchema(nowMs: number) {
  const serverDay = utcDay(nowMs);
  return z.object({
    today: z
      .string({ error: TODAY_INVALID })
      .refine(isCalendarDate, { error: TODAY_INVALID })
      .refine(
        (today) =>
          isCalendarDate(today) && Math.abs(daysBetween(serverDay, today)) <= MAX_TODAY_SKEW_DAYS,
        {
          error: TODAY_INVALID,
        },
      ),
  });
}

export type ProgressQuery = z.infer<ReturnType<typeof progressQuerySchema>>;

export function parseProgressQuery(query: unknown, nowMs: number): ParseResult<ProgressQuery> {
  return parseBody(progressQuerySchema(nowMs), query ?? {});
}

export const goalIdSchema = z.string().regex(GOAL_ID_PATTERN, { error: GOAL_ID_INVALID });

export function isValidGoalId(goalId: unknown): goalId is string {
  return goalIdSchema.safeParse(goalId).success;
}
