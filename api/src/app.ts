// Wires repositories, services and the router. Kept apart from handler.ts so tests can build
// the whole API over any DynamoDB client (DynamoDB Local or a mocked client).
import { randomUUID } from 'node:crypto';
import type { Db } from './repo/db';
import { createGoalsRepo } from './repo/goalsRepo';
import { createSessionsRepo } from './repo/sessionsRepo';
import { createIdempotencyRepo } from './repo/idempotencyRepo';
import { createGoalsService } from './services/goalsService';
import { createSessionsService } from './services/sessionsService';
import { createIdempotencyService } from './services/idempotency';
import { createWaitlistService } from './services/waitlistService';
import { createProgressService } from './services/progressService';
import type { Clock, IdGenerator } from './services/types';
import { createLogger, type RequestLogger } from './http/logger';
import { createRouter, type ApiEvent, type ApiResult } from './http/router';

export interface AppOptions {
  db: Db;
  clock?: Clock;
  newId?: IdGenerator;
  logger?: RequestLogger;
  /** U3: the published function version answered by GET /api/health. */
  version?: string | undefined;
}

export function createApp(options: AppOptions): (event: ApiEvent) => Promise<ApiResult> {
  const clock = options.clock ?? { now: () => Date.now() };
  const newId = options.newId ?? (() => randomUUID());
  const goalsRepo = createGoalsRepo(options.db);
  const logger = options.logger ?? createLogger();
  // U4: the backfill line (progress.backfill) goes through the same closed-field logger.
  const sessionsRepo = createSessionsRepo(options.db, {
    log: (entry) => logger.request(entry),
    now: () => clock.now(),
  });
  return createRouter({
    goals: createGoalsService({ goalsRepo, clock, newId }),
    waitlist: createWaitlistService({ goalsRepo, clock, newId }),
    sessions: createSessionsService({
      sessionsRepo,
      goals: goalsRepo,
      clock,
      newId,
    }),
    // U4: Progress reads the sessions only through SessionsInternal (C5).
    progress: createProgressService({ sessions: sessionsRepo, clock }),
    idempotency: createIdempotencyService(createIdempotencyRepo(options.db), clock),
    logger,
    ...(options.version ? { version: options.version } : {}),
  });
}
