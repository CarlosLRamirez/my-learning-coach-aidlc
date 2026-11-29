// In-memory repositories with the same contracts as the DynamoDB ones, injected into services.
// They apply the same conditions as the real transactions and throw the same reasons.
import {
  CAPS,
  type ActiveGoalAggregate,
  type FinishedGoalSummary,
  type LastClosedNote,
  type StoredGoalAggregate,
  type StudySession,
  type WaitingGoalSummary,
  type WaitlistInterest,
} from '../../../src/domain/entities';
import { milestoneSk, sessionSk } from '../../../src/domain/keys';
import { computeProgress } from '../../../src/domain/progress';
import { ConditionFailedError, type ReasonedItem } from '../../../src/repo/db';
import type { GoalsRepo } from '../../../src/repo/goalsRepo';
import type { IdempotencyRecord, IdempotencyRepo } from '../../../src/repo/idempotencyRepo';
import { IDEMPOTENCY_TTL_SECONDS } from '../../../src/repo/idempotencyRepo';
import {
  SessionConflictError,
  applyNotesPatch,
  classifyAutosave,
  computeAutosave,
  normalizeSession,
  type SessionsRepo,
  type StoredSession,
} from '../../../src/repo/sessionsRepo';

export function fakeClock(start = Date.parse('2026-11-27T15:00:00.000Z')) {
  let now = start;
  return {
    now: () => now,
    advance(ms: number) {
      now += ms;
    },
  };
}

export function sequentialIds(prefix = 'id') {
  let next = 0;
  return () => `${prefix}-${++next}`;
}

/** Deterministic ULID-shaped ids (26 Crockford characters) that sort in creation order. */
export function sequentialUlids() {
  let next = 0;
  return () => `01J${String(++next).padStart(23, '0')}`;
}

const clone = <T>(value: T): T => structuredClone(value);

function withCounters(aggregate: ActiveGoalAggregate): StoredGoalAggregate {
  const stored = aggregate as Partial<StoredGoalAggregate>;
  return {
    ...clone(aggregate),
    counters: stored.counters ?? {
      milestoneCount: aggregate.milestones.length,
      sourceCount: aggregate.sources.length,
    },
  };
}

export function fakeGoalsRepo(initial: ActiveGoalAggregate | null = null) {
  const goals = new Map<string, StoredGoalAggregate>();
  const waiting = new Map<string, WaitingGoalSummary>();
  const finished = new Map<string, FinishedGoalSummary>();
  const interests = new Map<string, WaitlistInterest>();
  let activeId: string | null = null;
  const writes: ReasonedItem[][] = [];
  const state = { activeSession: false };
  if (initial) {
    goals.set(initial.goal.goalId, withCounters(initial));
    activeId = initial.goal.goalId;
  }

  const fail = (reason: ConstructorParameters<typeof ConditionFailedError>[0]): never => {
    throw new ConditionFailedError(reason);
  };
  const editable = (goalId: string) => {
    const goal = goals.get(goalId);
    if (!goal || goal.goal.status !== 'active') fail('GOAL_NOT_EDITABLE');
    return goal!;
  };
  const record = (idempotency?: ReasonedItem) => writes.push(idempotency ? [idempotency] : []);

  function moveToWaiting(current: StoredGoalAggregate, now: string) {
    const stored = goals.get(current.goal.goalId);
    const stale =
      !stored ||
      stored.goal.status !== 'active' ||
      stored.counters.milestoneCount !== current.counters.milestoneCount ||
      current.milestones.some(
        (m) =>
          stored.milestones.find((s) => s.milestoneId === m.milestoneId)?.completed !== m.completed,
      );
    if (stale) fail('SNAPSHOT_STALE');
    if (state.activeSession) fail('ACTIVE_SESSION');
    stored!.goal = { ...stored!.goal, status: 'waiting', waitingSince: now };
    waiting.set(current.goal.goalId, {
      goalId: current.goal.goalId,
      name: current.goal.name,
      waitingSince: now,
      progress: computeProgress(current.milestones),
    });
  }

  function pointTo(goalId: string, currentId: string | null) {
    if (activeId !== currentId) fail('GOAL_CHANGED');
    if (!currentId && state.activeSession) fail('ACTIVE_SESSION');
    activeId = goalId;
  }

  const repo: GoalsRepo & {
    writes: ReasonedItem[][];
    state: typeof state;
    goals: typeof goals;
    applyCompletions(items: readonly ReasonedItem[], at: string): void;
  } = {
    writes,
    state,
    goals,
    async getActiveGoal() {
      return activeId ? clone(goals.get(activeId) ?? null) : null;
    },
    async getGoal(goalId) {
      return clone(goals.get(goalId) ?? null);
    },
    async getGoalById(goalId) {
      return clone(goals.get(goalId) ?? null);
    },
    async createGoal(aggregate, idempotency, replacing, now) {
      if (replacing) {
        moveToWaiting(replacing, now ?? aggregate.goal.createdAt);
        pointTo(aggregate.goal.goalId, replacing.goal.goalId);
      } else {
        if (activeId) fail('ACTIVE_GOAL_EXISTS');
        activeId = aggregate.goal.goalId;
      }
      goals.set(aggregate.goal.goalId, withCounters(aggregate));
      record(idempotency);
    },
    async updateGoal(goalId, fields, idempotency) {
      const stored = editable(goalId);
      stored.goal = { ...stored.goal, ...fields };
      record(idempotency);
    },
    async addMilestone(milestone, idempotency) {
      const stored = editable(milestone.goalId);
      if (stored.counters.milestoneCount >= CAPS.milestonesPerGoal) fail('LIMIT_REACHED');
      stored.milestones.push(clone(milestone));
      stored.counters.milestoneCount += 1;
      record(idempotency);
    },
    async updateMilestone(goalId, milestoneId, change, at, idempotency) {
      const stored = editable(goalId);
      const milestone = stored.milestones.find((m) => m.milestoneId === milestoneId);
      if (!milestone) return fail('ITEM_NOT_FOUND');
      if (change.title !== undefined) milestone.title = change.title;
      if (change.completed === true) {
        milestone.completed = true;
        milestone.completedAt ??= at;
      } else if (change.completed === false) {
        milestone.completed = false;
        delete milestone.completedAt;
      }
      record(idempotency);
    },
    async removeMilestone(goalId, milestoneId, idempotency) {
      const stored = editable(goalId);
      if (!stored.milestones.some((m) => m.milestoneId === milestoneId)) fail('ITEM_NOT_FOUND');
      if (stored.counters.milestoneCount <= 1) fail('LAST_MILESTONE');
      stored.milestones = stored.milestones.filter((m) => m.milestoneId !== milestoneId);
      stored.counters.milestoneCount -= 1;
      record(idempotency);
    },
    async addSource(source, idempotency) {
      const stored = editable(source.goalId);
      if (stored.counters.sourceCount >= CAPS.sourcesPerGoal) fail('LIMIT_REACHED');
      stored.sources.push(clone(source));
      stored.counters.sourceCount += 1;
      record(idempotency);
    },
    async removeSource(goalId, sourceId, idempotency) {
      const stored = editable(goalId);
      if (!stored.sources.some((s) => s.sourceId === sourceId)) fail('ITEM_NOT_FOUND');
      stored.sources = stored.sources.filter((s) => s.sourceId !== sourceId);
      stored.counters.sourceCount -= 1;
      record(idempotency);
    },
    async finishGoal({ goal }, finishedAt, idempotency) {
      const stored = editable(goal.goalId);
      if (stored.counters.milestoneCount === 0) fail('GOAL_NOT_EDITABLE');
      if (stored.milestones.some((m) => !m.completed)) fail('MILESTONES_PENDING');
      if (activeId !== goal.goalId) fail('GOAL_CHANGED');
      if (state.activeSession) fail('ACTIVE_SESSION');
      stored.goal = { ...stored.goal, status: 'finished', finishedAt };
      finished.set(goal.goalId, { goalId: goal.goalId, name: goal.name, finishedAt });
      activeId = null;
      record(idempotency);
    },
    async activateWaitingGoal({ target, current, now, idempotency }) {
      const stored = goals.get(target.goal.goalId);
      if (!stored || stored.goal.status !== 'waiting') fail('GOAL_NOT_EDITABLE');
      if (current) moveToWaiting(current, now);
      pointTo(target.goal.goalId, current?.goal.goalId ?? null);
      const { waitingSince: _paused, ...goal } = stored!.goal;
      stored!.goal = { ...goal, status: 'active' };
      waiting.delete(target.goal.goalId);
      record(idempotency);
    },
    async activateInterest({ interest, goal, current, now, idempotency }) {
      if (!interests.has(interest.interestId)) fail('ITEM_NOT_FOUND');
      if (current) moveToWaiting(current, now);
      pointTo(goal.goalId, current?.goal.goalId ?? null);
      interests.delete(interest.interestId);
      goals.set(goal.goalId, withCounters({ goal: clone(goal), milestones: [], sources: [] }));
      record(idempotency);
    },
    async listWaitingGoals() {
      return clone([...waiting.values()]);
    },
    async listFinishedGoals() {
      return clone([...finished.values()]);
    },
    async listWaitlist() {
      return clone(
        [...interests.values()].sort((a, b) => a.interestId.localeCompare(b.interestId)),
      );
    },
    async getInterest(interestId) {
      return clone(interests.get(interestId) ?? null);
    },
    async addInterest(interest, idempotency) {
      if (interests.size >= CAPS.waitlistInterests) fail('LIMIT_REACHED');
      interests.set(interest.interestId, clone(interest));
      record(idempotency);
    },
    async removeInterest(interestId, idempotency) {
      if (!interests.delete(interestId)) fail('ITEM_NOT_FOUND');
      record(idempotency);
    },
    completeMilestones(goalId, milestoneIds, transaction) {
      for (const id of milestoneIds) {
        transaction.push({
          item: {
            Update: {
              TableName: 'fake',
              Key: { PK: 'USER', SK: milestoneSk(goalId, id) },
              UpdateExpression: 'SET completed = :true',
              ConditionExpression: 'attribute_exists(PK)',
            },
          },
          reason: 'MILESTONE_NOT_IN_GOAL',
        });
      }
    },
    /** Applies the milestone updates of a close transaction, all or nothing. */
    applyCompletions(items, at) {
      const targets = items.map((entry) => {
        const sk = String(entry.item.Update?.Key?.SK ?? '');
        const owner = [...goals.values()].find((goal) =>
          goal.milestones.some((m) => milestoneSk(goal.goal.goalId, m.milestoneId) === sk),
        );
        const milestone = owner?.milestones.find(
          (m) => milestoneSk(owner.goal.goalId, m.milestoneId) === sk,
        );
        return milestone ?? fail('MILESTONE_NOT_IN_GOAL');
      });
      for (const milestone of targets) {
        milestone.completed = true;
        milestone.completedAt ??= at;
      }
    },
  };
  return repo;
}

export interface FakeSessionsOptions {
  /** Applies the extra items of the close transaction; without it they make the close fail. */
  applyExtra?: (items: readonly ReasonedItem[], closedAt: string) => void;
}

export function fakeSessionsRepo(options: FakeSessionsOptions = {}) {
  const sessions = new Map<string, StoredSession>();
  let activeSk: string | null = null;
  let lastClosed: LastClosedNote | null = null;
  const idempotencyItems: ReasonedItem[] = [];

  const repo: SessionsRepo & { idempotencyItems: ReasonedItem[]; all(): StudySession[] } = {
    idempotencyItems,
    all: () => [...sessions.values()].map((stored) => stored.session),
    async getActiveSession() {
      return activeSk ? (sessions.get(activeSk) ?? null) : null;
    },
    async findSessionById(sessionId) {
      return (
        [...sessions.values()].find((stored) => stored.session.sessionId === sessionId) ?? null
      );
    },
    async createSession(input, idempotency) {
      if (activeSk) throw new ConditionFailedError('ACTIVE_SESSION_EXISTS');
      const session = normalizeSession(input);
      const sk = sessionSk(session.startedAt, session.sessionId);
      sessions.set(sk, { session, sessionSk: sk });
      activeSk = sk;
      if (idempotency) idempotencyItems.push(idempotency);
      return { session, sessionSk: sk };
    },
    async updateNotes(sk, patch, buildIdempotency) {
      const stored = sessions.get(sk);
      if (!stored || stored.session.status !== 'active') {
        throw new ConditionFailedError('SESSION_NOT_ACTIVE');
      }
      const updated = applyNotesPatch(stored.session, patch);
      if (buildIdempotency) idempotencyItems.push(buildIdempotency(updated));
      sessions.set(sk, { session: updated, sessionSk: sk });
      return updated;
    },
    async closeSession({ sessionSk: sk, closed, extraItems, idempotency }) {
      const stored = sessions.get(sk);
      if (!stored || stored.session.status !== 'active') {
        throw new ConditionFailedError('SESSION_NOT_ACTIVE');
      }
      if (extraItems.length > 0) {
        if (!options.applyExtra) throw new ConditionFailedError('MILESTONE_NOT_IN_GOAL');
        options.applyExtra(extraItems, closed.closedAt ?? '');
      }
      sessions.set(sk, { session: closed, sessionSk: sk });
      activeSk = null;
      lastClosed = {
        closingNote: closed.closingNote ?? '',
        closedAt: closed.closedAt ?? '',
        sessionId: closed.sessionId,
      };
      if (idempotency) idempotencyItems.push(idempotency);
    },
    async getLastClosed() {
      return lastClosed;
    },
    // U4 (C5): the completed sessions closed between the two local days, both included.
    async listCompletedSessions({ fromDay, toDay }) {
      return [...sessions.values()]
        .map((stored) => stored.session)
        .filter(
          (session) =>
            session.status === 'completed' &&
            session.closedLocalDay !== undefined &&
            (fromDay === undefined || session.closedLocalDay >= fromDay) &&
            session.closedLocalDay <= toDay,
        )
        .map((session) => ({
          sessionId: session.sessionId,
          closedLocalDay: session.closedLocalDay ?? '',
          goalMet: session.goalMet === true,
          closedAt: session.closedAt ?? '',
        }));
    },
    // U3: same steps as the DynamoDB repository, without the race (one process, no await).
    async autosave(request) {
      const stored = sessions.get(request.sessionSk);
      if (!stored) throw new SessionConflictError('SESSION_NOT_ACTIVE', null);
      const current = stored.session;
      if (current.lastSaveKey && current.lastSaveKey === request.key) {
        return { session: current, notesKept: false, replayed: true };
      }
      const rejection = classifyAutosave(current, request);
      if (rejection) throw new SessionConflictError(rejection, current);
      const { updated, notesKept } = computeAutosave(current, request);
      sessions.set(request.sessionSk, { session: updated, sessionSk: request.sessionSk });
      return { session: updated, notesKept, replayed: false };
    },
    async discardSession({ sessionSk: sk, sessionId, discardedAt, idempotency }) {
      const stored = sessions.get(sk);
      if (!stored || stored.session.status !== 'active' || stored.session.sessionId !== sessionId) {
        throw new ConditionFailedError('SESSION_NOT_ACTIVE');
      }
      sessions.set(sk, {
        session: { ...stored.session, status: 'discarded', discardedAt },
        sessionSk: sk,
      });
      activeSk = null;
      if (idempotency) idempotencyItems.push(idempotency);
    },
  };
  return repo;
}

export function fakeIdempotencyRepo() {
  const records = new Map<string, IdempotencyRecord>();
  const repo: IdempotencyRepo & { commit(item: ReasonedItem): void; records: typeof records } = {
    records,
    async get(key, nowMs) {
      const record = records.get(key);
      if (!record || record.expiresAt <= Math.floor(nowMs / 1000)) return null;
      return record;
    },
    buildPut(record, nowMs) {
      const full: IdempotencyRecord = {
        ...record,
        createdAt: new Date(nowMs).toISOString(),
        expiresAt: Math.floor(nowMs / 1000) + IDEMPOTENCY_TTL_SECONDS,
      };
      return { item: { Put: { TableName: 'fake', Item: full } }, reason: 'IDEMPOTENCY_KEY_IN_USE' };
    },
    /** Simulates the transaction committing the idempotency item. */
    commit(item) {
      const record = item.item.Put?.Item as IdempotencyRecord | undefined;
      if (record) records.set(record.key, record);
    },
  };
  return repo;
}
