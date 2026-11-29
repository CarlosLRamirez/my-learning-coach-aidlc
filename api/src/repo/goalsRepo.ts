// Goals data access. Reads go by key or by prefix with strong consistency (NFR5.2, NFR3.6):
// the ACTIVE_GOAL pointer, one query by `GOAL#<id>` for the goal, its milestones and sources,
// and one query per list (`GOALSTATUS#<status>#`, `WAITLIST#`). Never a Scan (NFR5.7).
// Every write is one transaction with the items and conditions of reliability-design.md.
// Also exposes GoalsInternal (contract C5) for StudySession.
import { GetCommand, QueryCommand, type QueryCommandOutput } from '@aws-sdk/lib-dynamodb';
import {
  CAPS,
  type ActiveGoalAggregate,
  type FinishedGoalSummary,
  type GoalCounters,
  type MacroGoal,
  type Milestone,
  type Source,
  type StoredGoalAggregate,
  type WaitingGoalSummary,
  type WaitlistInterest,
} from '../domain/entities';
import {
  ACTIVE_GOAL_SK,
  ACTIVE_SESSION_SK,
  ItemType,
  USER_PK,
  WAITLIST_COUNT_SK,
  WAITLIST_PREFIX,
  goalSk,
  goalStatusPrefix,
  goalStatusSk,
  milestoneSk,
  sourceSk,
  waitlistSk,
  type IndexedGoalStatus,
} from '../domain/keys';
import { computeProgress } from '../domain/progress';
import {
  ConditionFailedError,
  call,
  stripKeys,
  type ConflictReason,
  type Db,
  type ReasonedItem,
  type TransactItem,
} from './db';
import { runTransaction } from './transactionErrors';

/** Contract C5: what StudySession (and later Progress) may use from Goals. */
export interface GoalsInternal {
  getActiveGoal(): Promise<ActiveGoalAggregate | null>;
  /**
   * Adds to `transaction` one update per milestone, each conditioned on the milestone
   * existing under `goalId`. The service passes only ids it already classified (NFR2.9): a
   * milestone already completed keeps its first `completedAt`.
   */
  completeMilestones(
    goalId: string,
    milestoneIds: readonly string[],
    transaction: ReasonedItem[],
    completedAt: string,
  ): void;
}

export type GoalFields = Partial<Pick<MacroGoal, 'name' | 'doneDefinition' | 'deadline'>>;

export interface MilestoneChange {
  title?: string | undefined;
  completed?: boolean | undefined;
}

export interface ActivateWaitingRequest {
  target: StoredGoalAggregate;
  /** The active goal that moves to waiting, or null when there is none. */
  current: StoredGoalAggregate | null;
  now: string;
  idempotency?: ReasonedItem | undefined;
}

export interface ActivateInterestRequest {
  interest: WaitlistInterest;
  /** The new goal built from the interest (name = title, no definition, date or milestones). */
  goal: MacroGoal;
  current: StoredGoalAggregate | null;
  now: string;
  idempotency?: ReasonedItem | undefined;
}

export interface GoalsRepo extends GoalsInternal {
  getActiveGoal(): Promise<StoredGoalAggregate | null>;
  /** Any goal by id, whatever its status. */
  getGoal(goalId: string): Promise<StoredGoalAggregate | null>;
  /**
   * U4 (BR15.3, NFR1.25): `GET /api/goals/{goalId}`. One strong query of the `GOAL#<goalId>`
   * prefix that keeps only that goal's own items (never the ones of a longer id that shares the
   * prefix), with every milestone and source; null when the goal does not exist.
   */
  getGoalById(goalId: string): Promise<StoredGoalAggregate | null>;
  /**
   * Creates the goal, its milestones and the ACTIVE_GOAL pointer in one transaction (BR2.4).
   * With `replacing`, that active goal moves to waiting in the same transaction (BR6.4).
   */
  createGoal(
    aggregate: ActiveGoalAggregate,
    idempotency?: ReasonedItem,
    replacing?: StoredGoalAggregate | null,
    now?: string,
  ): Promise<void>;
  updateGoal(goalId: string, fields: GoalFields, idempotency?: ReasonedItem): Promise<void>;
  addMilestone(milestone: Milestone, idempotency?: ReasonedItem): Promise<void>;
  updateMilestone(
    goalId: string,
    milestoneId: string,
    change: MilestoneChange,
    at: string,
    idempotency?: ReasonedItem,
  ): Promise<void>;
  removeMilestone(goalId: string, milestoneId: string, idempotency?: ReasonedItem): Promise<void>;
  addSource(source: Source, idempotency?: ReasonedItem): Promise<void>;
  removeSource(goalId: string, sourceId: string, idempotency?: ReasonedItem): Promise<void>;
  finishGoal(
    stored: StoredGoalAggregate,
    finishedAt: string,
    idempotency?: ReasonedItem,
  ): Promise<void>;
  activateWaitingGoal(request: ActivateWaitingRequest): Promise<void>;
  activateInterest(request: ActivateInterestRequest): Promise<void>;
  listWaitingGoals(): Promise<WaitingGoalSummary[]>;
  listFinishedGoals(): Promise<FinishedGoalSummary[]>;
  listWaitlist(): Promise<WaitlistInterest[]>;
  getInterest(interestId: string): Promise<WaitlistInterest | null>;
  addInterest(interest: WaitlistInterest, idempotency?: ReasonedItem): Promise<void>;
  removeInterest(interestId: string, idempotency?: ReasonedItem): Promise<void>;
}

type Item = Record<string, unknown>;

async function queryPrefix(db: Db, prefix: string): Promise<Item[]> {
  const items: Item[] = [];
  let startKey: Item | undefined;
  do {
    const page: QueryCommandOutput = await call(() =>
      db.client.send(
        new QueryCommand({
          TableName: db.tableName,
          KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
          ExpressionAttributeValues: { ':pk': USER_PK, ':prefix': prefix },
          ConsistentRead: true,
          ExclusiveStartKey: startKey,
        }),
      ),
    );
    items.push(...(page.Items ?? []));
    startKey = page.LastEvaluatedKey;
  } while (startKey);
  return items;
}

function toAggregate(items: Item[]): StoredGoalAggregate | null {
  const goalItem = items.find((item) => item.type === ItemType.Goal);
  if (!goalItem) return null;
  const milestones = items
    .filter((item) => item.type === ItemType.Milestone)
    .map((item) => stripKeys<Milestone>(item))
    .sort((a, b) => a.position - b.position);
  const sources = items
    .filter((item) => item.type === ItemType.Source)
    .map((item) => stripKeys<Source>(item));
  const { milestoneCount, sourceCount, ...goal } = stripKeys<MacroGoal & Partial<GoalCounters>>(
    goalItem,
  );
  const counters: GoalCounters = {
    milestoneCount: typeof milestoneCount === 'number' ? milestoneCount : milestones.length,
    sourceCount: typeof sourceCount === 'number' ? sourceCount : sources.length,
  };
  return { goal, milestones, sources, counters };
}

const sessionMustNotExist = (db: Db): ReasonedItem => ({
  item: {
    ConditionCheck: {
      TableName: db.tableName,
      Key: { PK: USER_PK, SK: ACTIVE_SESSION_SK },
      ConditionExpression: 'attribute_not_exists(PK)',
    },
  },
  reason: 'ACTIVE_SESSION',
});

export function createGoalsRepo(db: Db): GoalsRepo {
  const keyOf = (sk: string) => ({ PK: USER_PK, SK: sk });

  const put = (item: Item, condition?: string): TransactItem => ({
    Put: {
      TableName: db.tableName,
      Item: item,
      ...(condition ? { ConditionExpression: condition } : {}),
    },
  });

  const goalItem = (goal: MacroGoal, counters: GoalCounters): Item => ({
    PK: USER_PK,
    SK: goalSk(goal.goalId),
    type: ItemType.Goal,
    ...goal,
    ...counters,
  });

  const getItem = async (sk: string) =>
    (
      await call(() =>
        db.client.send(
          new GetCommand({ TableName: db.tableName, Key: keyOf(sk), ConsistentRead: true }),
        ),
      )
    ).Item;

  /** Pointer to the new active goal: replaces A, or is created when there is none. */
  function pointerTo(goalId: string, currentId: string | null, reason: ConflictReason) {
    const item: TransactItem = currentId
      ? {
          Update: {
            TableName: db.tableName,
            Key: keyOf(ACTIVE_GOAL_SK),
            UpdateExpression: 'SET goalId = :new',
            ConditionExpression: 'goalId = :current',
            ExpressionAttributeValues: { ':new': goalId, ':current': currentId },
          },
        }
      : put(
          { PK: USER_PK, SK: ACTIVE_GOAL_SK, type: ItemType.ActiveGoal, goalId },
          'attribute_not_exists(PK)',
        );
    return { item, reason };
  }

  /**
   * The active goal A moves to waiting (BR6.4, BR6.5): only its item, its index item and the
   * pointer change. The index copies the progress read; one ConditionCheck per milestone and
   * the counter condition make the transaction fail if that copy went stale (plan, point 3).
   */
  function moveToWaiting(current: StoredGoalAggregate, now: string): ReasonedItem[] {
    const { goal, milestones, counters } = current;
    const index: WaitingGoalSummary = {
      goalId: goal.goalId,
      name: goal.name,
      waitingSince: now,
      progress: computeProgress(milestones),
    };
    return [
      {
        item: {
          Update: {
            TableName: db.tableName,
            Key: keyOf(goalSk(goal.goalId)),
            UpdateExpression: 'SET #status = :waiting, waitingSince = :now',
            ConditionExpression: '#status = :active AND milestoneCount = :count',
            ExpressionAttributeNames: { '#status': 'status' },
            ExpressionAttributeValues: {
              ':waiting': 'waiting',
              ':active': 'active',
              ':now': now,
              ':count': counters.milestoneCount,
            },
          },
        },
        reason: 'SNAPSHOT_STALE',
      },
      {
        item: put({
          PK: USER_PK,
          SK: goalStatusSk('waiting', goal.goalId),
          type: ItemType.GoalStatusIndex,
          ...index,
        }),
      },
      ...milestones.map((milestone): ReasonedItem => ({
        item: {
          ConditionCheck: {
            TableName: db.tableName,
            Key: keyOf(milestoneSk(goal.goalId, milestone.milestoneId)),
            ConditionExpression: 'completed = :completed',
            ExpressionAttributeValues: { ':completed': milestone.completed },
          },
        },
        reason: 'SNAPSHOT_STALE',
      })),
    ];
  }

  /** Counter change on the goal item, guarded by `status = active` and `extraCondition`. */
  function goalCounterUpdate(
    goalId: string,
    counter: keyof GoalCounters,
    delta: 1 | -1,
    extraCondition: string | null,
    limit?: number,
  ): ReasonedItem {
    const values: Item = { ':delta': delta, ':active': 'active' };
    if (limit !== undefined) values[':limit'] = limit;
    return {
      item: {
        Update: {
          TableName: db.tableName,
          Key: keyOf(goalSk(goalId)),
          UpdateExpression: `SET ${counter} = ${counter} + :delta`,
          ConditionExpression: extraCondition
            ? `#status = :active AND ${extraCondition}`
            : '#status = :active',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: values,
        },
      },
      reason: extraCondition ? 'GOAL_GUARD' : 'GOAL_NOT_EDITABLE',
    };
  }

  const goalMustBeActive = (goalId: string): ReasonedItem => ({
    item: {
      ConditionCheck: {
        TableName: db.tableName,
        Key: keyOf(goalSk(goalId)),
        ConditionExpression: '#status = :active',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: { ':active': 'active' },
      },
    },
    reason: 'GOAL_NOT_EDITABLE',
  });

  const deleteExisting = (sk: string): ReasonedItem => ({
    item: {
      Delete: {
        TableName: db.tableName,
        Key: keyOf(sk),
        ConditionExpression: 'attribute_exists(PK)',
      },
    },
    reason: 'ITEM_NOT_FOUND',
  });

  /** Runs a transaction whose goal item carries a GOAL_GUARD and names what failed. */
  async function guarded(goalId: string, items: ReasonedItem[], whenActive: ConflictReason) {
    try {
      await runTransaction(db, items);
    } catch (error) {
      if (!(error instanceof ConditionFailedError) || error.reason !== 'GOAL_GUARD') throw error;
      const stored = await getItem(goalSk(goalId));
      throw new ConditionFailedError(
        stored?.status === 'active' ? whenActive : 'GOAL_NOT_EDITABLE',
      );
    }
  }

  const withIdempotency = (items: ReasonedItem[], idempotency?: ReasonedItem) =>
    idempotency ? [...items, idempotency] : items;

  async function listIndex(status: IndexedGoalStatus): Promise<Item[]> {
    return (await queryPrefix(db, goalStatusPrefix(status))).map((item) => stripKeys<Item>(item));
  }

  return {
    async getActiveGoal() {
      const pointer = await getItem(ACTIVE_GOAL_SK);
      const goalId = pointer?.goalId;
      if (typeof goalId !== 'string') return null;
      return toAggregate(await queryPrefix(db, goalSk(goalId)));
    },

    async getGoal(goalId) {
      return toAggregate(await queryPrefix(db, goalSk(goalId)));
    },

    async getGoalById(goalId) {
      const own = goalSk(goalId);
      const items = await queryPrefix(db, own);
      return toAggregate(
        items.filter((item) => item.SK === own || String(item.SK).startsWith(`${own}#`)),
      );
    },

    async createGoal({ goal, milestones, sources }, idempotency, replacing, now) {
      const counters = { milestoneCount: milestones.length, sourceCount: sources.length };
      const items: ReasonedItem[] = [
        replacing
          ? pointerTo(goal.goalId, replacing.goal.goalId, 'GOAL_CHANGED')
          : pointerTo(goal.goalId, null, 'ACTIVE_GOAL_EXISTS'),
        { item: put(goalItem(goal, counters), 'attribute_not_exists(PK)') },
        ...milestones.map((milestone) => ({
          item: put(
            {
              PK: USER_PK,
              SK: milestoneSk(goal.goalId, milestone.milestoneId),
              type: ItemType.Milestone,
              ...milestone,
            },
            'attribute_not_exists(PK)',
          ),
        })),
      ];
      if (replacing) {
        items.push(...moveToWaiting(replacing, now ?? goal.createdAt), sessionMustNotExist(db));
      }
      await runTransaction(db, withIdempotency(items, idempotency));
    },

    async updateGoal(goalId, fields, idempotency) {
      const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
      const names: Record<string, string> = { '#status': 'status' };
      const values: Item = { ':active': 'active' };
      const assignments = entries.map(([field, value], index) => {
        names[`#f${index}`] = field;
        values[`:v${index}`] = value;
        return `#f${index} = :v${index}`;
      });
      const update: ReasonedItem = {
        item: {
          Update: {
            TableName: db.tableName,
            Key: keyOf(goalSk(goalId)),
            UpdateExpression: `SET ${assignments.join(', ')}`,
            ConditionExpression: 'attribute_exists(PK) AND #status = :active',
            ExpressionAttributeNames: names,
            ExpressionAttributeValues: values,
          },
        },
        reason: 'GOAL_NOT_EDITABLE',
      };
      await runTransaction(db, withIdempotency([update], idempotency));
    },

    async addMilestone(milestone, idempotency) {
      const items: ReasonedItem[] = [
        {
          item: put(
            {
              PK: USER_PK,
              SK: milestoneSk(milestone.goalId, milestone.milestoneId),
              type: ItemType.Milestone,
              ...milestone,
            },
            'attribute_not_exists(PK)',
          ),
        },
        goalCounterUpdate(
          milestone.goalId,
          'milestoneCount',
          1,
          'milestoneCount < :limit',
          CAPS.milestonesPerGoal,
        ),
      ];
      await guarded(milestone.goalId, withIdempotency(items, idempotency), 'LIMIT_REACHED');
    },

    async updateMilestone(goalId, milestoneId, change, at, idempotency) {
      const sets: string[] = [];
      const removes: string[] = [];
      const values: Item = {};
      if (change.title !== undefined) {
        sets.push('title = :title');
        values[':title'] = change.title;
      }
      if (change.completed === true) {
        sets.push('completed = :true', 'completedAt = if_not_exists(completedAt, :at)');
        values[':true'] = true;
        values[':at'] = at;
      } else if (change.completed === false) {
        sets.push('completed = :false');
        removes.push('completedAt');
        values[':false'] = false;
      }
      const expression = [
        sets.length > 0 ? `SET ${sets.join(', ')}` : '',
        removes.length > 0 ? `REMOVE ${removes.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join(' ');
      const items: ReasonedItem[] = [
        {
          item: {
            Update: {
              TableName: db.tableName,
              Key: keyOf(milestoneSk(goalId, milestoneId)),
              UpdateExpression: expression,
              ConditionExpression: 'attribute_exists(PK)',
              ExpressionAttributeValues: values,
            },
          },
          reason: 'ITEM_NOT_FOUND',
        },
        goalMustBeActive(goalId),
      ];
      await runTransaction(db, withIdempotency(items, idempotency));
    },

    async removeMilestone(goalId, milestoneId, idempotency) {
      const items = [
        deleteExisting(milestoneSk(goalId, milestoneId)),
        // BR5.2: the last milestone is never removed.
        goalCounterUpdate(goalId, 'milestoneCount', -1, 'milestoneCount > :limit', 1),
      ];
      await guarded(goalId, withIdempotency(items, idempotency), 'LAST_MILESTONE');
    },

    async addSource(source, idempotency) {
      const items: ReasonedItem[] = [
        {
          item: put(
            {
              PK: USER_PK,
              SK: sourceSk(source.goalId, source.sourceId),
              type: ItemType.Source,
              ...source,
            },
            'attribute_not_exists(PK)',
          ),
        },
        goalCounterUpdate(
          source.goalId,
          'sourceCount',
          1,
          'sourceCount < :limit',
          CAPS.sourcesPerGoal,
        ),
      ];
      await guarded(source.goalId, withIdempotency(items, idempotency), 'LIMIT_REACHED');
    },

    async removeSource(goalId, sourceId, idempotency) {
      const items = [
        deleteExisting(sourceSk(goalId, sourceId)),
        goalCounterUpdate(goalId, 'sourceCount', -1, null),
      ];
      await runTransaction(db, withIdempotency(items, idempotency));
    },

    async finishGoal({ goal, milestones }, finishedAt, idempotency) {
      const summary: FinishedGoalSummary = { goalId: goal.goalId, name: goal.name, finishedAt };
      const items: ReasonedItem[] = [
        {
          item: {
            Update: {
              TableName: db.tableName,
              Key: keyOf(goalSk(goal.goalId)),
              UpdateExpression: 'SET #status = :finished, finishedAt = :at',
              ConditionExpression: '#status = :active AND milestoneCount > :zero',
              ExpressionAttributeNames: { '#status': 'status' },
              ExpressionAttributeValues: {
                ':finished': 'finished',
                ':active': 'active',
                ':at': finishedAt,
                ':zero': 0,
              },
            },
          },
          reason: 'GOAL_NOT_EDITABLE',
        },
        ...milestones.map((milestone): ReasonedItem => ({
          item: {
            ConditionCheck: {
              TableName: db.tableName,
              Key: keyOf(milestoneSk(goal.goalId, milestone.milestoneId)),
              ConditionExpression: 'completed = :true',
              ExpressionAttributeValues: { ':true': true },
            },
          },
          reason: 'MILESTONES_PENDING',
        })),
        {
          item: {
            Delete: {
              TableName: db.tableName,
              Key: keyOf(ACTIVE_GOAL_SK),
              ConditionExpression: 'goalId = :goal',
              ExpressionAttributeValues: { ':goal': goal.goalId },
            },
          },
          reason: 'GOAL_CHANGED',
        },
        {
          item: put({
            PK: USER_PK,
            SK: goalStatusSk('finished', goal.goalId),
            type: ItemType.GoalStatusIndex,
            ...summary,
          }),
        },
        sessionMustNotExist(db),
      ];
      await runTransaction(db, withIdempotency(items, idempotency));
    },

    async activateWaitingGoal({ target, current, now, idempotency }) {
      const goalId = target.goal.goalId;
      const items: ReasonedItem[] = [
        ...(current ? moveToWaiting(current, now) : []),
        {
          item: {
            Update: {
              TableName: db.tableName,
              Key: keyOf(goalSk(goalId)),
              UpdateExpression: 'SET #status = :active REMOVE waitingSince',
              ConditionExpression: '#status = :waiting',
              ExpressionAttributeNames: { '#status': 'status' },
              ExpressionAttributeValues: { ':active': 'active', ':waiting': 'waiting' },
            },
          },
          reason: 'GOAL_NOT_EDITABLE',
        },
        { ...deleteExisting(goalStatusSk('waiting', goalId)), reason: 'GOAL_NOT_EDITABLE' },
        pointerTo(goalId, current?.goal.goalId ?? null, 'GOAL_CHANGED'),
        sessionMustNotExist(db),
      ];
      await runTransaction(db, withIdempotency(items, idempotency));
    },

    async activateInterest({ interest, goal, current, now, idempotency }) {
      const items: ReasonedItem[] = [
        ...(current ? moveToWaiting(current, now) : []),
        {
          item: put(
            goalItem(goal, { milestoneCount: 0, sourceCount: 0 }),
            'attribute_not_exists(PK)',
          ),
        },
        deleteExisting(waitlistSk(interest.interestId)),
        {
          item: {
            Update: {
              TableName: db.tableName,
              Key: keyOf(WAITLIST_COUNT_SK),
              UpdateExpression: 'SET #count = #count - :one',
              ConditionExpression: '#count > :zero',
              ExpressionAttributeNames: { '#count': 'count' },
              ExpressionAttributeValues: { ':one': 1, ':zero': 0 },
            },
          },
        },
        pointerTo(goal.goalId, current?.goal.goalId ?? null, 'GOAL_CHANGED'),
        sessionMustNotExist(db),
      ];
      await runTransaction(db, withIdempotency(items, idempotency));
    },

    async listWaitingGoals() {
      return (await listIndex('waiting')).map((item) => ({
        goalId: String(item.goalId),
        name: String(item.name),
        waitingSince: String(item.waitingSince),
        progress: item.progress as WaitingGoalSummary['progress'],
      }));
    },

    async listFinishedGoals() {
      return (await listIndex('finished')).map((item) => ({
        goalId: String(item.goalId),
        name: String(item.name),
        finishedAt: String(item.finishedAt),
      }));
    },

    async listWaitlist() {
      return (await queryPrefix(db, WAITLIST_PREFIX)).map((item) =>
        stripKeys<WaitlistInterest>(item),
      );
    },

    async getInterest(interestId) {
      const item = await getItem(waitlistSk(interestId));
      return item && item.type === ItemType.WaitlistInterest
        ? stripKeys<WaitlistInterest>(item)
        : null;
    },

    async addInterest(interest, idempotency) {
      const items: ReasonedItem[] = [
        {
          item: put(
            {
              PK: USER_PK,
              SK: waitlistSk(interest.interestId),
              type: ItemType.WaitlistInterest,
              ...interest,
            },
            'attribute_not_exists(PK)',
          ),
        },
        {
          item: {
            Update: {
              TableName: db.tableName,
              Key: keyOf(WAITLIST_COUNT_SK),
              UpdateExpression: 'SET #count = if_not_exists(#count, :zero) + :one, #type = :type',
              ConditionExpression: 'attribute_not_exists(PK) OR #count < :limit',
              ExpressionAttributeNames: { '#count': 'count', '#type': 'type' },
              ExpressionAttributeValues: {
                ':zero': 0,
                ':one': 1,
                ':limit': CAPS.waitlistInterests,
                ':type': ItemType.WaitlistCount,
              },
            },
          },
          reason: 'LIMIT_REACHED',
        },
      ];
      await runTransaction(db, withIdempotency(items, idempotency));
    },

    async removeInterest(interestId, idempotency) {
      const items: ReasonedItem[] = [
        deleteExisting(waitlistSk(interestId)),
        {
          item: {
            Update: {
              TableName: db.tableName,
              Key: keyOf(WAITLIST_COUNT_SK),
              UpdateExpression: 'SET #count = #count - :one',
              ConditionExpression: '#count > :zero',
              ExpressionAttributeNames: { '#count': 'count' },
              ExpressionAttributeValues: { ':one': 1, ':zero': 0 },
            },
          },
        },
      ];
      await runTransaction(db, withIdempotency(items, idempotency));
    },

    completeMilestones(goalId, milestoneIds, transaction, completedAt) {
      for (const milestoneId of milestoneIds) {
        transaction.push({
          item: {
            Update: {
              TableName: db.tableName,
              Key: keyOf(milestoneSk(goalId, milestoneId)),
              UpdateExpression:
                'SET completed = :true, completedAt = if_not_exists(completedAt, :at)',
              ConditionExpression: 'attribute_exists(PK) AND #type = :milestone',
              ExpressionAttributeNames: { '#type': 'type' },
              ExpressionAttributeValues: {
                ':true': true,
                ':at': completedAt,
                ':milestone': ItemType.Milestone,
              },
            },
          },
          reason: 'MILESTONE_NOT_IN_GOAL',
        });
      }
    },
  };
}
