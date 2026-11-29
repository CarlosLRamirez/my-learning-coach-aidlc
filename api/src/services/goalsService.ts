// Goals business logic (U1: BR2.1, BR2.3, BR2.4; U2: BR5.1-BR5.7, BR6.4-BR6.6, BR7.1, BR7.2,
// BR8.1, BR8.3, BR8.4) and the `Goal` response of contract C2.
// Every write reads the goal first, answers the rule it breaks with its own 409 code, and then
// runs one transaction whose conditions repeat those checks against concurrent changes.
import type { ZodType } from 'zod';
import type {
  ActiveGoalAggregate,
  GoalView,
  Milestone,
  StoredGoalAggregate,
} from '../domain/entities';
import { CAPS } from '../domain/entities';
import { belongsToGoal, childId, ulid } from '../domain/ids';
import { computeProgress } from '../domain/progress';
import { GOAL_ID_INVALID, isValidGoalId } from '../domain/progress/schemas';
import { isReadyToStudy } from '../domain/readiness';
import {
  activateSchema,
  addMilestoneSchema,
  addSourceSchema,
  createGoalSchema,
  listGoalsQuerySchema,
  parseBody,
  patchGoalSchema,
  patchMilestoneSchema,
} from '../domain/schemas';
import { ConditionFailedError, type ConflictReason } from '../repo/db';
import type { GoalsRepo } from '../repo/goalsRepo';
import { RULE_MESSAGES } from '../repo/transactionErrors';
import { AppError, conflict, notFound, validationError } from '../http/errors';
import type { Clock, IdGenerator, IdempotencyItemBuilder, ServiceResponse } from './types';

export const ACTIVE_GOAL_EXISTS_MESSAGE = 'Ya tienes una meta activa';
export const NO_ACTIVE_GOAL_MESSAGE = 'Aún no tienes una meta macro.';

export const GOAL_MESSAGES = {
  goalNotFound: 'No encontré esa meta.',
  milestoneNotFound: 'No encontré ese hito.',
  sourceNotFound: 'No encontré esa fuente.',
  finishedReadOnly: 'Las metas terminadas solo se consultan.',
  waitingReadOnly: 'Activa esta meta para editarla.',
  notWaiting: 'Esa meta no está en la lista de espera.',
  lastMilestone: RULE_MESSAGES.LAST_MILESTONE,
  milestonesPending: RULE_MESSAGES.MILESTONES_PENDING,
  milestoneLimit: `Puedes tener hasta ${CAPS.milestonesPerGoal} hitos por meta.`,
  sourceLimit: `Puedes tener hasta ${CAPS.sourcesPerGoal} fuentes por meta.`,
  activeSessionOnFinish: 'Termina o descarta la sesión activa antes de terminar la meta.',
} as const;

export function toGoalView({ goal, milestones, sources }: ActiveGoalAggregate): GoalView {
  return {
    goalId: goal.goalId,
    name: goal.name,
    doneDefinition: goal.doneDefinition,
    deadline: goal.deadline || null,
    status: goal.status,
    milestones: milestones.map(({ milestoneId, title, completed }) => ({
      milestoneId,
      title,
      completed,
    })),
    sources: sources.map(({ sourceId, name }) => ({ sourceId, name })),
    progress: computeProgress(milestones),
    // Computed on every read (BR6.6): definition, date and at least one milestone.
    readyToStudy: isReadyToStudy(goal, milestones.length),
    ...(goal.finishedAt ? { finishedAt: goal.finishedAt } : {}),
  };
}

export interface GoalsService {
  getActiveGoal(): Promise<ServiceResponse>;
  /** U4 (BR15.3): any goal by id with its milestones and sources, read-only; 404 if missing. */
  getGoal(goalId: string): Promise<ServiceResponse>;
  createGoal(body: unknown, idempotency?: IdempotencyItemBuilder): Promise<ServiceResponse>;
  updateGoal(
    goalId: string,
    body: unknown,
    idempotency?: IdempotencyItemBuilder,
  ): Promise<ServiceResponse>;
  addMilestone(
    goalId: string,
    body: unknown,
    idempotency?: IdempotencyItemBuilder,
  ): Promise<ServiceResponse>;
  updateMilestone(
    goalId: string,
    milestoneId: string,
    body: unknown,
    idempotency?: IdempotencyItemBuilder,
  ): Promise<ServiceResponse>;
  removeMilestone(
    goalId: string,
    milestoneId: string,
    idempotency?: IdempotencyItemBuilder,
  ): Promise<ServiceResponse>;
  addSource(
    goalId: string,
    body: unknown,
    idempotency?: IdempotencyItemBuilder,
  ): Promise<ServiceResponse>;
  removeSource(
    goalId: string,
    sourceId: string,
    idempotency?: IdempotencyItemBuilder,
  ): Promise<ServiceResponse>;
  finishGoal(goalId: string, idempotency?: IdempotencyItemBuilder): Promise<ServiceResponse>;
  activateGoal(
    goalId: string,
    body: unknown,
    idempotency?: IdempotencyItemBuilder,
  ): Promise<ServiceResponse>;
  listGoals(query: unknown): Promise<ServiceResponse>;
}

export interface GoalsServiceDeps {
  goalsRepo: GoalsRepo;
  clock: Clock;
  /** Goal ids. */
  newId: IdGenerator;
  /** ULID part of milestone and source ids (`<goalId>-<ULID>`). */
  newUlid?: IdGenerator;
}

export function parseOrThrow<T>(schema: ZodType<T>, body: unknown): T {
  const parsed = parseBody(schema, body);
  if (!parsed.ok) throw validationError(parsed.fields);
  return parsed.data;
}

/** Turns the reasons listed in `answers` into their AppError; anything else propagates. */
export function rethrowAs(
  error: unknown,
  answers: Partial<Record<ConflictReason, AppError>>,
): never {
  if (error instanceof ConditionFailedError) {
    const answer = answers[error.reason];
    if (answer) throw answer;
  }
  throw error;
}

/** Runs `attempt` again once when the progress copied to the waiting index went stale. */
export async function retryStaleSnapshot<T>(attempt: () => Promise<T>): Promise<T> {
  try {
    return await attempt();
  } catch (error) {
    if (!(error instanceof ConditionFailedError) || error.reason !== 'SNAPSHOT_STALE') throw error;
    return attempt();
  }
}

export const activeGoalExists = () => conflict('ACTIVE_GOAL_EXISTS', ACTIVE_GOAL_EXISTS_MESSAGE);

export function createGoalsService(deps: GoalsServiceDeps): GoalsService {
  const { goalsRepo, clock, newId } = deps;
  const newUlid = deps.newUlid ?? (() => ulid());
  const nowIso = () => new Date(clock.now()).toISOString();
  const goalNotFound = () => notFound('GOAL_NOT_FOUND', GOAL_MESSAGES.goalNotFound);
  const milestoneNotFound = () => notFound('MILESTONE_NOT_FOUND', GOAL_MESSAGES.milestoneNotFound);
  const sourceNotFound = () => notFound('SOURCE_NOT_FOUND', GOAL_MESSAGES.sourceNotFound);
  const notEditable = (status: string) =>
    conflict(
      'GOAL_NOT_EDITABLE',
      status === 'finished' ? GOAL_MESSAGES.finishedReadOnly : GOAL_MESSAGES.waitingReadOnly,
    );

  /** BR8.3, BR5.7: only the active goal is edited (the transaction checks it again). */
  async function requireEditable(goalId: string): Promise<StoredGoalAggregate> {
    const aggregate = await goalsRepo.getGoal(goalId);
    if (!aggregate) throw goalNotFound();
    if (aggregate.goal.status !== 'active') throw notEditable(aggregate.goal.status);
    return aggregate;
  }

  /** NFR1.15: a milestone or source id in the route must be of the route's goal, else 404. */
  function requireChild<T extends { goalId: string }>(
    items: readonly T[],
    goalId: string,
    id: string,
    idOf: (item: T) => string,
    missing: () => AppError,
  ): T {
    const found = belongsToGoal(id, goalId) ? items.find((item) => idOf(item) === id) : undefined;
    if (!found) throw missing();
    return found;
  }

  /** The goal stopped being active between the read and the write. */
  const editableAnswers = () => ({
    GOAL_NOT_EDITABLE: conflict('GOAL_NOT_EDITABLE', RULE_MESSAGES.GOAL_NOT_EDITABLE),
  });

  async function saveAnd(
    write: () => Promise<void>,
    response: ServiceResponse,
    answers: Partial<Record<ConflictReason, AppError>>,
  ): Promise<ServiceResponse> {
    try {
      await write();
    } catch (error) {
      rethrowAs(error, answers);
    }
    return response;
  }

  return {
    async getActiveGoal() {
      const aggregate = await goalsRepo.getActiveGoal();
      if (!aggregate) throw notFound('NO_ACTIVE_GOAL', NO_ACTIVE_GOAL_MESSAGE);
      return { status: 200, body: toGoalView(aggregate) };
    },

    async getGoal(goalId) {
      // NFR1.23: the id has the format of U2 before anything is read.
      if (!isValidGoalId(goalId)) throw validationError({ goalId: GOAL_ID_INVALID });
      const aggregate = await goalsRepo.getGoalById(goalId);
      if (!aggregate) throw goalNotFound();
      return { status: 200, body: toGoalView(aggregate) };
    },

    async createGoal(body, idempotency) {
      const { name, doneDefinition, deadline, milestones, confirmReplace } = parseOrThrow(
        createGoalSchema,
        body,
      );
      const goalId = newId();
      const createdAt = nowIso();
      const aggregate: ActiveGoalAggregate = {
        goal: { goalId, name, doneDefinition, deadline, status: 'active', createdAt },
        milestones: milestones.map((title, position) => ({
          milestoneId: childId(goalId, newUlid()),
          goalId,
          title,
          position,
          completed: false,
        })),
        sources: [],
      };
      const response: ServiceResponse = { status: 201, body: toGoalView(aggregate) };
      await retryStaleSnapshot(async () => {
        // BR6.4: with an active goal, creating needs confirmReplace; that goal then waits.
        const current = await goalsRepo.getActiveGoal();
        if (current && !confirmReplace) throw activeGoalExists();
        try {
          await goalsRepo.createGoal(aggregate, idempotency?.(response), current, createdAt);
        } catch (error) {
          rethrowAs(error, { ACTIVE_GOAL_EXISTS: activeGoalExists() });
        }
      });
      return response;
    },

    async updateGoal(goalId, body, idempotency) {
      const fields = parseOrThrow(patchGoalSchema, body);
      const aggregate = await requireEditable(goalId);
      const updated = { ...aggregate, goal: { ...aggregate.goal, ...fields } };
      const response = { status: 200, body: toGoalView(updated) };
      return saveAnd(
        () => goalsRepo.updateGoal(goalId, fields, idempotency?.(response)),
        response,
        editableAnswers(),
      );
    },

    async addMilestone(goalId, body, idempotency) {
      const { title } = parseOrThrow(addMilestoneSchema, body);
      const aggregate = await requireEditable(goalId);
      const limit = conflict('LIMIT_REACHED', GOAL_MESSAGES.milestoneLimit);
      if (aggregate.counters.milestoneCount >= CAPS.milestonesPerGoal) throw limit;
      // BR8.4: a new milestone goes last.
      const position = Math.max(-1, ...aggregate.milestones.map((m) => m.position)) + 1;
      const milestone: Milestone = {
        milestoneId: childId(goalId, newUlid()),
        goalId,
        title,
        position,
        completed: false,
      };
      const updated = { ...aggregate, milestones: [...aggregate.milestones, milestone] };
      const response = { status: 201, body: toGoalView(updated) };
      return saveAnd(() => goalsRepo.addMilestone(milestone, idempotency?.(response)), response, {
        ...editableAnswers(),
        LIMIT_REACHED: limit,
      });
    },

    async updateMilestone(goalId, milestoneId, body, idempotency) {
      const change = parseOrThrow(patchMilestoneSchema, body);
      if (!belongsToGoal(milestoneId, goalId)) throw milestoneNotFound();
      const aggregate = await requireEditable(goalId);
      requireChild(
        aggregate.milestones,
        goalId,
        milestoneId,
        (m) => m.milestoneId,
        milestoneNotFound,
      );
      // BR5.3: marking or unmarking changes the progress at once.
      const milestones = aggregate.milestones.map((milestone) =>
        milestone.milestoneId === milestoneId
          ? {
              ...milestone,
              title: change.title ?? milestone.title,
              completed: change.completed ?? milestone.completed,
            }
          : milestone,
      );
      const response = { status: 200, body: toGoalView({ ...aggregate, milestones }) };
      return saveAnd(
        () =>
          goalsRepo.updateMilestone(goalId, milestoneId, change, nowIso(), idempotency?.(response)),
        response,
        { ...editableAnswers(), ITEM_NOT_FOUND: milestoneNotFound() },
      );
    },

    async removeMilestone(goalId, milestoneId, idempotency) {
      if (!belongsToGoal(milestoneId, goalId)) throw milestoneNotFound();
      const aggregate = await requireEditable(goalId);
      requireChild(
        aggregate.milestones,
        goalId,
        milestoneId,
        (m) => m.milestoneId,
        milestoneNotFound,
      );
      const lastMilestone = conflict('LAST_MILESTONE', GOAL_MESSAGES.lastMilestone);
      // BR5.2: the goal always keeps at least one milestone.
      if (aggregate.milestones.length <= 1) throw lastMilestone;
      const milestones = aggregate.milestones.filter((m) => m.milestoneId !== milestoneId);
      const response = { status: 200, body: toGoalView({ ...aggregate, milestones }) };
      return saveAnd(
        () => goalsRepo.removeMilestone(goalId, milestoneId, idempotency?.(response)),
        response,
        {
          ...editableAnswers(),
          LAST_MILESTONE: lastMilestone,
          ITEM_NOT_FOUND: milestoneNotFound(),
        },
      );
    },

    async addSource(goalId, body, idempotency) {
      const { name } = parseOrThrow(addSourceSchema, body);
      const aggregate = await requireEditable(goalId);
      const limit = conflict('LIMIT_REACHED', GOAL_MESSAGES.sourceLimit);
      if (aggregate.counters.sourceCount >= CAPS.sourcesPerGoal) throw limit;
      const source = { sourceId: childId(goalId, newUlid()), goalId, name, createdAt: nowIso() };
      const updated = { ...aggregate, sources: [...aggregate.sources, source] };
      const response = { status: 201, body: toGoalView(updated) };
      return saveAnd(() => goalsRepo.addSource(source, idempotency?.(response)), response, {
        ...editableAnswers(),
        LIMIT_REACHED: limit,
      });
    },

    async removeSource(goalId, sourceId, idempotency) {
      if (!belongsToGoal(sourceId, goalId)) throw sourceNotFound();
      const aggregate = await requireEditable(goalId);
      requireChild(aggregate.sources, goalId, sourceId, (s) => s.sourceId, sourceNotFound);
      // BR7.2: past sessions keep their sourceId; only the goal's list changes.
      const sources = aggregate.sources.filter((source) => source.sourceId !== sourceId);
      const response = { status: 200, body: toGoalView({ ...aggregate, sources }) };
      return saveAnd(
        () => goalsRepo.removeSource(goalId, sourceId, idempotency?.(response)),
        response,
        { ...editableAnswers(), ITEM_NOT_FOUND: sourceNotFound() },
      );
    },

    async finishGoal(goalId, idempotency) {
      const aggregate = await requireEditable(goalId);
      const pending = conflict('MILESTONES_PENDING', GOAL_MESSAGES.milestonesPending);
      // BR5.6: only with at least one milestone and every milestone completed.
      const { milestones } = aggregate;
      if (milestones.length === 0 || milestones.some((m) => !m.completed)) throw pending;
      const finishedAt = nowIso();
      const finished = {
        ...aggregate,
        goal: { ...aggregate.goal, status: 'finished' as const, finishedAt },
      };
      const response = { status: 200, body: toGoalView(finished) };
      return saveAnd(
        () => goalsRepo.finishGoal(aggregate, finishedAt, idempotency?.(response)),
        response,
        {
          ...editableAnswers(),
          MILESTONES_PENDING: pending,
          ACTIVE_SESSION: conflict('ACTIVE_SESSION', GOAL_MESSAGES.activeSessionOnFinish),
        },
      );
    },

    async activateGoal(goalId, body, idempotency) {
      const { confirmReplace } = parseOrThrow(activateSchema, body);
      const now = nowIso();
      let response: ServiceResponse | undefined;
      await retryStaleSnapshot(async () => {
        const target = await goalsRepo.getGoal(goalId);
        if (!target) throw goalNotFound();
        // Q3/BR5.7: a finished goal never comes back; only a waiting goal is activated.
        if (target.goal.status === 'finished') throw notEditable('finished');
        if (target.goal.status !== 'waiting') {
          throw conflict('GOAL_NOT_EDITABLE', GOAL_MESSAGES.notWaiting);
        }
        const current = await goalsRepo.getActiveGoal();
        if (current && !confirmReplace) throw activeGoalExists();
        const { waitingSince: _paused, ...goal } = target.goal;
        response = {
          status: 200,
          body: toGoalView({ ...target, goal: { ...goal, status: 'active' } }),
        };
        const stored = response;
        try {
          await goalsRepo.activateWaitingGoal({
            target,
            current,
            now,
            idempotency: idempotency?.(stored),
          });
        } catch (error) {
          rethrowAs(error, {
            GOAL_NOT_EDITABLE: conflict('GOAL_NOT_EDITABLE', GOAL_MESSAGES.notWaiting),
          });
        }
      });
      return response as ServiceResponse;
    },

    async listGoals(query) {
      const { status } = parseOrThrow(listGoalsQuerySchema, query);
      if (status === 'waiting') {
        const goals = await goalsRepo.listWaitingGoals();
        goals.sort((a, b) => a.waitingSince.localeCompare(b.waitingSince));
        return { status: 200, body: { goals } };
      }
      const goals = await goalsRepo.listFinishedGoals();
      // The most recently finished first (scalability-design.md).
      goals.sort((a, b) => b.finishedAt.localeCompare(a.finishedAt));
      return { status: 200, body: { goals } };
    },
  };
}
