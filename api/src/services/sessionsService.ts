// StudySession business logic (BR3.1-BR3.9; U2: BR7.3, BR8.2, NFR2.9, NFR2.10; U3: BR9.5,
// BR10.4, BR10.5, BR11.5, BR12.2). Goals are reached only through GoalsInternal (C5).
import type { SessionView, StudySession } from '../domain/entities';
import { belongsToGoal } from '../domain/ids';
import { INITIAL_PHASE } from '../domain/pomodoro';
import {
  autosaveSessionSchema,
  closeSessionSchema,
  parseBody,
  patchSessionSchema,
  startSessionSchema,
} from '../domain/schemas';
import { ConditionFailedError, type ReasonedItem } from '../repo/db';
import type { GoalsInternal } from '../repo/goalsRepo';
import { RULE_MESSAGES } from '../repo/transactionErrors';
import {
  SessionConflictError,
  resolveSourceName,
  type AutosaveRequest,
  type SessionsRepo,
  type StoredSession,
} from '../repo/sessionsRepo';
import { conflict, notFound, validationError } from '../http/errors';
import { toGoalView } from './goalsService';
import type { Clock, IdGenerator, IdempotencyItemBuilder, ServiceResponse } from './types';

/** U3: the 409 codes of the autosave (NFR8.11) with the text each one carries. */
export const AUTOSAVE_CONFLICT_MESSAGES = {
  SESSION_NOT_ACTIVE: 'La sesión ya no está activa.',
  SESSION_TAKEN: 'Esta sesión sigue en otra pestaña.',
  REVISION_STALE: 'La sesión tiene un guardado más reciente.',
  CONFLICT: RULE_MESSAGES.CONFLICT,
} as const;

/** C3 `Session` as the API answers it: `lastSaveKey` stays on the server (U3). */
export function toSessionView(session: StudySession, sourceName?: string): SessionView {
  const { lastSaveKey: _key, ...view } = session;
  return sourceName === undefined ? view : { ...view, sourceName };
}

export const MESSAGES = {
  noActiveGoal: 'Primero crea tu meta macro.',
  goalNotReady: 'Completa la fecha y al menos un hito para empezar',
  sessionAlreadyActive: 'Ya tienes una sesión activa. Te llevo a ella.',
  sessionNotActive: 'La sesión ya no está activa.',
  sessionNotFound: 'No encontré esa sesión.',
  noClosedSessions: 'Todavía no hay sesiones.',
  noActiveSession: 'No hay una sesión activa.',
  sourceNotInGoal: 'La fuente no es de tu meta activa.',
  milestoneNotInGoal: 'Algún hito no es de tu meta activa.',
} as const;

export interface SessionsService {
  getActiveSession(): Promise<ServiceResponse>;
  startSession(body: unknown, idempotency?: IdempotencyItemBuilder): Promise<ServiceResponse>;
  saveNotes(
    sessionId: string,
    body: unknown,
    idempotency?: IdempotencyItemBuilder,
  ): Promise<ServiceResponse>;
  closeSession(
    sessionId: string,
    body: unknown,
    idempotency?: IdempotencyItemBuilder,
  ): Promise<ServiceResponse>;
  getLastClosingNote(): Promise<ServiceResponse>;
  /**
   * U3 autosave and take-over (BR10.1, BR10.4, BR10.5): `PATCH /api/sessions/{id}` since U3.
   * `idempotencyKey` is kept on the session as `lastSaveKey` instead of an IDEMP# item.
   */
  autosave(sessionId: string, body: unknown, idempotencyKey: string): Promise<ServiceResponse>;
  /** U3 discard (BR12.2): any tab may discard, it is an explicit decision of the user. */
  discard(sessionId: string, idempotency?: IdempotencyItemBuilder): Promise<ServiceResponse>;
}

export interface SessionsServiceDeps {
  sessionsRepo: SessionsRepo;
  goals: GoalsInternal;
  clock: Clock;
  newId: IdGenerator;
}

const isConflict = (error: unknown, ...reasons: string[]) =>
  error instanceof ConditionFailedError && reasons.includes(error.reason);

/** NFR1.19: the autosave body, validated (with the Pomodoro values of pomodoro.ts) or a 400. */
function parseAutosave(body: unknown) {
  const parsed = parseBody(autosaveSessionSchema, body);
  if (!parsed.ok) throw validationError(parsed.fields);
  return parsed.data;
}

export function createSessionsService(deps: SessionsServiceDeps): SessionsService {
  const { sessionsRepo, goals, clock, newId } = deps;

  const alreadyActive = (session: StudySession) =>
    conflict('SESSION_ALREADY_ACTIVE', MESSAGES.sessionAlreadyActive, {
      session: toSessionView(session),
    });

  /** NFR2.13: every autosave 409 carries the stored session, with its owner and revision. */
  const autosaveConflict = (error: SessionConflictError) => {
    const code = error.reason as keyof typeof AUTOSAVE_CONFLICT_MESSAGES;
    return conflict(code, AUTOSAVE_CONFLICT_MESSAGES[code] ?? RULE_MESSAGES.CONFLICT, {
      session: error.session ? toSessionView(error.session) : null,
    });
  };

  function toAutosaveRequest(
    stored: StoredSession,
    data: NonNullable<ReturnType<typeof parseAutosave>>,
    key: string,
  ): AutosaveRequest {
    // The schema only accepts the three clock fields together (NFR1.19).
    const { pomodoroPhase: phase, pomodoroCycle: cycle, phaseRemainingSeconds } = data;
    const clockState =
      phase !== undefined && cycle !== undefined && phaseRemainingSeconds !== undefined
        ? { phase, cycle, remainingSeconds: phaseRemainingSeconds }
        : undefined;
    return {
      sessionSk: stored.sessionSk,
      key,
      tabId: data.tabId,
      baseRevision: data.baseRevision,
      takeOver: data.takeOver === true,
      changes: {
        notes: data.notes,
        workSecondsAccumulated: data.workSecondsAccumulated,
        clock: clockState,
        paused: data.paused,
        pauseReason: data.pauseReason,
        clientUpdatedAt: data.clientUpdatedAt ?? new Date(clock.now()).toISOString(),
      },
    };
  }

  async function requireSession(sessionId: string): Promise<StoredSession> {
    const stored = await sessionsRepo.findSessionById(sessionId);
    if (!stored) throw notFound('SESSION_NOT_FOUND', MESSAGES.sessionNotFound);
    return stored;
  }

  async function checkStartPreconditions(
    sourceId: string | null | undefined,
  ): Promise<{ goalId: string; sourceName?: string }> {
    const aggregate = await goals.getActiveGoal();
    if (!aggregate) throw conflict('NO_ACTIVE_GOAL', MESSAGES.noActiveGoal);
    if (!toGoalView(aggregate).readyToStudy) {
      throw conflict('GOAL_NOT_READY', MESSAGES.goalNotReady);
    }
    // BR3.2, BR7.3, NFR1.15: the source is optional; when given it carries the prefix of the
    // active goal and exists under it.
    const goalId = aggregate.goal.goalId;
    const source =
      sourceId && belongsToGoal(sourceId, goalId)
        ? aggregate.sources.find((candidate) => candidate.sourceId === sourceId)
        : undefined;
    if (sourceId && !source) {
      throw validationError({ sourceId: MESSAGES.sourceNotInGoal });
    }
    const active = await sessionsRepo.getActiveSession();
    if (active) throw alreadyActive(active.session);
    // BR11.5: the name is already at hand here, so starting needs no other read.
    return source ? { goalId, sourceName: source.name } : { goalId };
  }

  /**
   * NFR2.9, BR8.2: an id without the prefix of the session's goal is of another goal (400, and
   * nothing is saved); an id with the prefix that is no longer among the goal's milestones was
   * removed meanwhile and is dropped. Only existing milestones reach completeMilestones (C5).
   */
  async function classifyMilestones(goalId: string, ids: readonly string[]): Promise<string[]> {
    if (ids.length === 0) return [];
    if (ids.some((id) => !belongsToGoal(id, goalId))) {
      throw validationError({ completedMilestoneIds: MESSAGES.milestoneNotInGoal });
    }
    const aggregate = await goals.getActiveGoal();
    const existing = new Set(
      aggregate?.goal.goalId === goalId ? aggregate.milestones.map((m) => m.milestoneId) : [],
    );
    return [...new Set(ids)].filter((id) => existing.has(id));
  }

  async function writeClose(
    stored: StoredSession,
    closed: StudySession,
    idempotency: IdempotencyItemBuilder | undefined,
  ): Promise<ServiceResponse> {
    const extraItems: ReasonedItem[] = [];
    const closedAt = closed.closedAt ?? new Date(clock.now()).toISOString();
    goals.completeMilestones(closed.goalId, closed.completedMilestoneIds, extraItems, closedAt);
    const response: ServiceResponse = { status: 200, body: toSessionView(closed) };
    await sessionsRepo.closeSession({
      sessionSk: stored.sessionSk,
      closed,
      extraItems,
      idempotency: idempotency?.(response),
    });
    return response;
  }

  return {
    async getActiveSession() {
      const active = await sessionsRepo.getActiveSession();
      if (!active) throw notFound('NO_ACTIVE_SESSION', MESSAGES.noActiveSession);
      // BR11.5: the source's name travels with the session, so P3 needs no other read.
      const sourceName = await resolveSourceName(goals, active.session);
      return { status: 200, body: toSessionView(active.session, sourceName) };
    },

    async startSession(body, idempotency) {
      const parsed = parseBody(startSessionSchema, body);
      if (!parsed.ok) throw validationError(parsed.fields);
      const { goalId, sourceName } = await checkStartPreconditions(parsed.data.sourceId);
      const session: StudySession = {
        sessionId: newId(),
        goalId,
        todayGoal: parsed.data.todayGoal,
        sourceId: parsed.data.sourceId ?? null,
        status: 'active',
        startedAt: new Date(clock.now()).toISOString(),
        workSecondsAccumulated: 0,
        notes: '',
        completedMilestoneIds: [],
        // U3 (BR9.1, NFR2.15): the Pomodoro starts on work, cycle 1, 25:00, owned by the tab
        // that started it, at revision 0 and with no save applied yet.
        pomodoroPhase: INITIAL_PHASE.phase,
        pomodoroCycle: INITIAL_PHASE.cycle,
        phaseRemainingSeconds: INITIAL_PHASE.remainingSeconds,
        paused: false,
        ...(parsed.data.tabId ? { ownerTabId: parsed.data.tabId } : {}),
        revision: 0,
        lastSaveKey: '',
      };
      const response: ServiceResponse = { status: 201, body: toSessionView(session, sourceName) };
      try {
        await sessionsRepo.createSession(session, idempotency?.(response));
      } catch (error) {
        if (!isConflict(error, 'ACTIVE_SESSION_EXISTS')) throw error;
        const active = await sessionsRepo.getActiveSession();
        if (active) throw alreadyActive(active.session);
        throw conflict('SESSION_ALREADY_ACTIVE', MESSAGES.sessionAlreadyActive);
      }
      return response;
    },

    async saveNotes(sessionId, body, idempotency) {
      const parsed = parseBody(patchSessionSchema, body);
      if (!parsed.ok) throw validationError(parsed.fields);
      const stored = await requireSession(sessionId);
      if (stored.session.status !== 'active') {
        throw conflict('SESSION_NOT_ACTIVE', MESSAGES.sessionNotActive);
      }
      const patch = {
        notes: parsed.data.notes,
        workSecondsAccumulated: parsed.data.workSecondsAccumulated,
        clientUpdatedAt: parsed.data.clientUpdatedAt ?? new Date(clock.now()).toISOString(),
      };
      try {
        const updated = await sessionsRepo.updateNotes(
          stored.sessionSk,
          patch,
          idempotency && ((session) => idempotency({ status: 200, body: toSessionView(session) })),
        );
        return { status: 200, body: toSessionView(updated) };
      } catch (error) {
        if (isConflict(error, 'SESSION_NOT_ACTIVE', 'SESSION_CHANGED')) {
          throw conflict('SESSION_NOT_ACTIVE', MESSAGES.sessionNotActive);
        }
        throw error;
      }
    },

    async closeSession(sessionId, body, idempotency) {
      const parsed = parseBody(closeSessionSchema, body);
      if (!parsed.ok) throw validationError(parsed.fields);
      const stored = await requireSession(sessionId);
      // BR3.7: closing an already completed session returns that same session.
      if (stored.session.status === 'completed') {
        return { status: 200, body: toSessionView(stored.session) };
      }
      if (stored.session.status !== 'active') {
        throw conflict('SESSION_NOT_ACTIVE', MESSAGES.sessionNotActive);
      }
      const requested = parsed.data.completedMilestoneIds;
      const closed: StudySession = {
        ...stored.session,
        status: 'completed',
        closedAt: new Date(clock.now()).toISOString(),
        closedLocalDay: parsed.data.closedLocalDay,
        closingNote: parsed.data.closingNote,
        goalMet: parsed.data.goalMet,
        completedMilestoneIds: await classifyMilestones(stored.session.goalId, requested),
      };
      try {
        try {
          return await writeClose(stored, closed, idempotency);
        } catch (error) {
          // A milestone was removed between the read and the transaction: read again once.
          if (
            !isConflict(error, 'MILESTONE_NOT_IN_GOAL') ||
            closed.completedMilestoneIds.length === 0
          )
            throw error;
          const remaining = await classifyMilestones(stored.session.goalId, requested);
          return await writeClose(
            stored,
            { ...closed, completedMilestoneIds: remaining },
            idempotency,
          );
        }
      } catch (error) {
        if (isConflict(error, 'MILESTONE_NOT_IN_GOAL')) {
          throw validationError({ completedMilestoneIds: MESSAGES.milestoneNotInGoal });
        }
        if (!isConflict(error, 'SESSION_NOT_ACTIVE')) throw error;
        // Lost a race with another close: answer like BR3.7 when it was completed.
        const latest = await requireSession(sessionId);
        if (latest.session.status === 'completed') {
          return { status: 200, body: toSessionView(latest.session) };
        }
        throw conflict('SESSION_NOT_ACTIVE', MESSAGES.sessionNotActive);
      }
    },

    async autosave(sessionId, body, idempotencyKey) {
      const data = parseAutosave(body);
      const stored = await requireSession(sessionId);
      try {
        const result = await sessionsRepo.autosave(toAutosaveRequest(stored, data, idempotencyKey));
        const view = toSessionView(result.session);
        // BR10.5: a take-over tells the tab whether its notes were kept aside.
        return {
          status: 200,
          body: data.takeOver ? { ...view, notesKept: result.notesKept } : view,
        };
      } catch (error) {
        if (error instanceof SessionConflictError) throw autosaveConflict(error);
        throw error;
      }
    },

    async discard(sessionId, idempotency) {
      const stored = await requireSession(sessionId);
      if (stored.session.status !== 'active') {
        throw conflict('SESSION_NOT_ACTIVE', MESSAGES.sessionNotActive);
      }
      const discardedAt = new Date(clock.now()).toISOString();
      const discarded: StudySession = { ...stored.session, status: 'discarded', discardedAt };
      const response: ServiceResponse = { status: 200, body: toSessionView(discarded) };
      try {
        await sessionsRepo.discardSession({
          sessionSk: stored.sessionSk,
          sessionId,
          discardedAt,
          idempotency: idempotency?.(response),
        });
      } catch (error) {
        // BR12.2: it was closed or discarded meanwhile (in another tab).
        if (isConflict(error, 'SESSION_NOT_ACTIVE')) {
          throw conflict('SESSION_NOT_ACTIVE', MESSAGES.sessionNotActive);
        }
        throw error;
      }
      return response;
    },

    async getLastClosingNote() {
      const last = await sessionsRepo.getLastClosed();
      if (!last) throw notFound('NO_CLOSED_SESSIONS', MESSAGES.noClosedSessions);
      return { status: 200, body: { closingNote: last.closingNote, closedAt: last.closedAt } };
    },
  };
}
