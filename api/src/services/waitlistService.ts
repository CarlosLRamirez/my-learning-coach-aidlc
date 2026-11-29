// Waitlist business logic (BR6.1-BR6.6, Q2): interests are added and removed with validation,
// and `GET /api/waitlist` returns one list that mixes interests and paused goals with their
// progress (`kind: interest | goal`), oldest first.
import type { MacroGoal, WaitlistEntry, WaitlistInterest } from '../domain/entities';
import { CAPS } from '../domain/entities';
import { isUlid, ulid } from '../domain/ids';
import { activateSchema, addInterestSchema } from '../domain/schemas';
import type { GoalsRepo } from '../repo/goalsRepo';
import { conflict, notFound } from '../http/errors';
import {
  activeGoalExists,
  parseOrThrow,
  rethrowAs,
  retryStaleSnapshot,
  toGoalView,
} from './goalsService';
import type { Clock, IdGenerator, IdempotencyItemBuilder, ServiceResponse } from './types';

export const WAITLIST_MESSAGES = {
  interestNotFound: 'No encontré ese interés.',
  limit: `Tu lista de espera admite hasta ${CAPS.waitlistInterests} intereses.`,
} as const;

export interface WaitlistService {
  list(): Promise<ServiceResponse>;
  add(body: unknown, idempotency?: IdempotencyItemBuilder): Promise<ServiceResponse>;
  remove(interestId: string, idempotency?: IdempotencyItemBuilder): Promise<ServiceResponse>;
  activate(
    interestId: string,
    body: unknown,
    idempotency?: IdempotencyItemBuilder,
  ): Promise<ServiceResponse>;
}

export interface WaitlistServiceDeps {
  goalsRepo: GoalsRepo;
  clock: Clock;
  /** Id of the goal created when an interest is activated. */
  newId: IdGenerator;
  /** Interest ids (ULID: a prefix query returns them in creation order). */
  newUlid?: IdGenerator;
}

const sortKey = (entry: WaitlistEntry) =>
  entry.kind === 'interest' ? entry.createdAt : entry.waitingSince;

/** BR6.3: one list ordered by createdAt (interests) or waitingSince (goals), oldest first. */
export function mergeWaitlist(
  interests: readonly WaitlistInterest[],
  goals: readonly Extract<WaitlistEntry, { kind: 'goal' }>[],
): WaitlistEntry[] {
  const entries: WaitlistEntry[] = [
    ...interests.map((interest) => ({ kind: 'interest' as const, ...interest })),
    ...goals,
  ];
  return entries.sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
}

export function createWaitlistService(deps: WaitlistServiceDeps): WaitlistService {
  const { goalsRepo, clock, newId } = deps;
  const newUlid = deps.newUlid ?? (() => ulid());
  const nowIso = () => new Date(clock.now()).toISOString();
  const interestNotFound = () => notFound('INTEREST_NOT_FOUND', WAITLIST_MESSAGES.interestNotFound);

  return {
    async list() {
      const [interests, goals] = await Promise.all([
        goalsRepo.listWaitlist(),
        goalsRepo.listWaitingGoals(),
      ]);
      const waitingGoals = goals.map((goal) => ({ kind: 'goal' as const, ...goal }));
      return { status: 200, body: { items: mergeWaitlist(interests, waitingGoals) } };
    },

    async add(body, idempotency) {
      const { title } = parseOrThrow(addInterestSchema, body);
      const interest: WaitlistInterest = { interestId: newUlid(), title, createdAt: nowIso() };
      const response = { status: 201, body: { kind: 'interest', ...interest } };
      try {
        await goalsRepo.addInterest(interest, idempotency?.(response));
      } catch (error) {
        rethrowAs(error, { LIMIT_REACHED: conflict('LIMIT_REACHED', WAITLIST_MESSAGES.limit) });
      }
      return response;
    },

    async remove(interestId, idempotency) {
      if (!isUlid(interestId)) throw interestNotFound();
      const response = { status: 200, body: { interestId } };
      try {
        await goalsRepo.removeInterest(interestId, idempotency?.(response));
      } catch (error) {
        rethrowAs(error, { ITEM_NOT_FOUND: interestNotFound() });
      }
      return response;
    },

    async activate(interestId, body, idempotency) {
      const { confirmReplace } = parseOrThrow(activateSchema, body);
      if (!isUlid(interestId)) throw interestNotFound();
      const now = nowIso();
      // BR6.6: the goal keeps only the title; it is not ready to study until completed.
      const goal: MacroGoal = {
        goalId: newId(),
        name: '',
        doneDefinition: null,
        deadline: null,
        status: 'active',
        createdAt: now,
      };
      let response: ServiceResponse | undefined;
      await retryStaleSnapshot(async () => {
        const interest = await goalsRepo.getInterest(interestId);
        if (!interest) throw interestNotFound();
        const current = await goalsRepo.getActiveGoal();
        if (current && !confirmReplace) throw activeGoalExists();
        const created = { ...goal, name: interest.title };
        const answer = {
          status: 201,
          body: toGoalView({ goal: created, milestones: [], sources: [] }),
        };
        response = answer;
        try {
          await goalsRepo.activateInterest({
            interest,
            goal: created,
            current,
            now,
            idempotency: idempotency?.(answer),
          });
        } catch (error) {
          rethrowAs(error, { ITEM_NOT_FOUND: interestNotFound() });
        }
      });
      return response as ServiceResponse;
    },
  };
}
