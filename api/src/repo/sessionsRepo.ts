// StudySession data access. The ACTIVE_SESSION pointer stores the full session sort key
// (`sessionSk`) so one read reaches the session (infrastructure-specification.md).
// Every state change is one conditional transaction (NFR2.3, BR3.3, BR3.7), except the U3
// autosave, which is one conditional UpdateItem on `revision` and `status` (reliability-design.md).
// U4 (reliability-design.md, NFR2.18, NFR2.20; plan, points 1 and 2): the close transaction also
// writes the session's `CLOSED#<closedLocalDay>#<closedAt>#<sessionId>` record, and
// SessionsInternal.listCompletedSessions (C5) reads only those records, with a strong read, so
// Progress never reads notes. Sessions completed before U4 get their record from a one-off,
// idempotent backfill that ends by writing PROGRESS_BACKFILLED.
import {
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
  type QueryCommandOutput,
} from '@aws-sdk/lib-dynamodb';
import type {
  CompletedSession,
  LastClosedNote,
  PauseReason,
  PomodoroPhase,
  StudySession,
} from '../domain/entities';
import { INITIAL_PHASE } from '../domain/pomodoro';
import {
  ACTIVE_GOAL_SK,
  ACTIVE_SESSION_SK,
  CLOSED_PREFIX,
  ItemType,
  LAST_CLOSED_SK,
  PROGRESS_BACKFILLED_SK,
  SESSION_PREFIX,
  USER_PK,
  closedFromSk,
  closedSk,
  closedToSk,
  goalSk,
  sessionSk as buildSessionSk,
} from '../domain/keys';
import { ConditionFailedError, call, stripKeys, type Db, type ReasonedItem } from './db';
import type { GoalsInternal } from './goalsRepo';
import { runTransaction } from './transactionErrors';

export interface StoredSession {
  session: StudySession;
  sessionSk: string;
}

export interface NotesPatch {
  notes?: string | undefined;
  workSecondsAccumulated?: number | undefined;
  clientUpdatedAt: string;
}

export interface CloseRequest {
  sessionSk: string;
  /** The session as it must be stored once closed (status `completed`). */
  closed: StudySession;
  /** Extra items of the same transaction, e.g. GoalsInternal.completeMilestones. */
  extraItems: ReasonedItem[];
  idempotency?: ReasonedItem | undefined;
}

/** U3: the clock and notes state a tab sends with every autosave (C3 additions). */
export interface SessionChanges {
  notes?: string | undefined;
  workSecondsAccumulated?: number | undefined;
  clock?: { phase: PomodoroPhase; cycle: number; remainingSeconds: number } | undefined;
  paused?: boolean | undefined;
  pauseReason?: PauseReason | undefined;
  clientUpdatedAt: string;
}

export interface AutosaveRequest {
  sessionSk: string;
  /** The Idempotency-Key of this save, stored as `lastSaveKey` (NFR2.16). */
  key: string;
  tabId: string;
  baseRevision: number;
  /** BR10.5: this tab becomes the owner. */
  takeOver: boolean;
  changes: SessionChanges;
}

export interface AutosaveResult {
  session: StudySession;
  /** A take-over from an older revision kept the stored notes (BR10.5). */
  notesKept: boolean;
  /** The key equals `lastSaveKey`: that save was already applied and nothing was written. */
  replayed: boolean;
}

export type AutosaveRejection = 'SESSION_NOT_ACTIVE' | 'SESSION_TAKEN' | 'REVISION_STALE';

/**
 * A rejected autosave or discard: the reason plus the session as it is stored, which the 409
 * carries so the tab can adopt its `ownerTabId` and `revision` (NFR2.13).
 */
export class SessionConflictError extends ConditionFailedError {
  constructor(
    reason: AutosaveRejection | 'CONFLICT',
    readonly session: StudySession | null,
  ) {
    super(reason);
  }
}

export interface DiscardRequest {
  sessionSk: string;
  sessionId: string;
  discardedAt: string;
  idempotency?: ReasonedItem | undefined;
}

/** C5 range of listCompletedSessions: local days, both included; without fromDay, all history. */
export interface CompletedRange {
  fromDay?: string | undefined;
  toDay: string;
}

/** Contract C5: what Progress (U4) may use from StudySession. */
export interface SessionsInternal {
  /**
   * The completed sessions closed between `fromDay` and `toDay` (local days), read from the
   * CLOSED# records with a strong read and every page; discarded sessions never have one.
   */
  listCompletedSessions(range: CompletedRange): Promise<CompletedSession[]>;
}

/** One line of the function log, through the closed field list of logger.ts. */
export type RepoLog = (entry: Record<string, unknown>) => void;

export interface SessionsRepoOptions {
  /** Where the backfill line goes (`progress.backfill`, monitoring-design.md). */
  log?: RepoLog;
  /** Epoch milliseconds, for the date stored on PROGRESS_BACKFILLED. */
  now?: () => number;
}

/** Operation name of the backfill log line. */
export const BACKFILL_OPERATION = 'progress.backfill';

/** NFR2.18: the close transaction has at most 45 items (4 + the CLOSED# record + 40 milestones). */
export const MAX_CLOSE_TRANSACTION_ITEMS = 45;

export interface SessionsRepo extends SessionsInternal {
  getActiveSession(): Promise<StoredSession | null>;
  /** The active session when the id matches it, otherwise one of the most recent sessions. */
  findSessionById(sessionId: string): Promise<StoredSession | null>;
  createSession(session: StudySession, idempotency?: ReasonedItem): Promise<StoredSession>;
  /**
   * Saves notes while the session is active. `workSecondsAccumulated` only grows; notes older
   * than the stored `clientUpdatedAt` are ignored. `buildIdempotency` receives the result so the
   * idempotency record stores exactly what is returned.
   */
  updateNotes(
    sessionSk: string,
    patch: NotesPatch,
    buildIdempotency?: (updated: StudySession) => ReasonedItem,
  ): Promise<StudySession>;
  closeSession(request: CloseRequest): Promise<void>;
  getLastClosed(): Promise<LastClosedNote | null>;
  /**
   * U3 autosave (NFR2.13, NFR2.14, NFR2.16): strong read, replay of `lastSaveKey`, owner and
   * revision checks, then one conditional UpdateItem; read again once if it loses a race, then
   * CONFLICT. Rejections throw SessionConflictError.
   */
  autosave(request: AutosaveRequest): Promise<AutosaveResult>;
  /**
   * U3 discard (NFR2.17): one transaction that marks the session `discarded` while it is active,
   * deletes ACTIVE_SESSION and writes the idempotency record. LAST_CLOSED is not touched.
   */
  discardSession(request: DiscardRequest): Promise<void>;
}

/** How many of the most recent sessions `findSessionById` looks at (one bounded query). */
export const RECENT_SESSIONS_LOOKUP = 50;
const MAX_OPTIMISTIC_ATTEMPTS = 2;

/**
 * NFR9.5: a session stored before U3 has no clock state, owner or revision; it is read as work,
 * cycle 1, 25:00, running, revision 0 and without owner, so the first tab takes it over.
 */
export function normalizeSession(stored: StudySession): StudySession {
  const partial = stored as Partial<StudySession> & StudySession;
  return {
    ...stored,
    pomodoroPhase: partial.pomodoroPhase ?? INITIAL_PHASE.phase,
    pomodoroCycle: partial.pomodoroCycle ?? INITIAL_PHASE.cycle,
    phaseRemainingSeconds: partial.phaseRemainingSeconds ?? INITIAL_PHASE.remainingSeconds,
    paused: partial.paused ?? false,
    revision: partial.revision ?? 0,
    lastSaveKey: partial.lastSaveKey ?? '',
  };
}

export const DELETED_SOURCE_NAME = 'Fuente eliminada';

/**
 * BR11.5: the name of the session's source, read through GoalsInternal (C5: StudySession never
 * reads Goals items directly). An active session always belongs to the active goal (NFR2.10).
 * "Fuente eliminada" when the source was removed afterwards; undefined without a source.
 */
export async function resolveSourceName(
  goals: Pick<GoalsInternal, 'getActiveGoal'>,
  session: Pick<StudySession, 'goalId' | 'sourceId'>,
): Promise<string | undefined> {
  if (!session.sourceId) return undefined;
  const aggregate = await goals.getActiveGoal();
  const source =
    aggregate?.goal.goalId === session.goalId
      ? aggregate.sources.find((candidate) => candidate.sourceId === session.sourceId)
      : undefined;
  return source?.name ?? DELETED_SOURCE_NAME;
}

/** Step 3 of the PATCH algorithm: why the save cannot be applied, or null when it can. */
export function classifyAutosave(
  current: StudySession,
  request: Pick<AutosaveRequest, 'tabId' | 'baseRevision' | 'takeOver'>,
): AutosaveRejection | null {
  if (current.status !== 'active') return 'SESSION_NOT_ACTIVE';
  if (request.takeOver) return null;
  if (current.ownerTabId !== request.tabId) return 'SESSION_TAKEN';
  if (current.revision !== request.baseRevision) return 'REVISION_STALE';
  return null;
}

/**
 * Step 4: the new state. The work time never goes down (NFR2.14). A take-over applies the tab's
 * notes and clock only when it knew the stored revision or a newer one; otherwise the stored
 * ones stay and `notesKept` tells the tab (BR10.5).
 */
export function computeAutosave(
  current: StudySession,
  request: Pick<AutosaveRequest, 'key' | 'tabId' | 'baseRevision' | 'takeOver' | 'changes'>,
): { updated: StudySession; notesKept: boolean } {
  const { changes } = request;
  const isStaleTakeOver = request.takeOver && request.baseRevision < current.revision;
  const applies = !isStaleTakeOver;
  const notes = applies && changes.notes !== undefined ? changes.notes : current.notes;
  const clock = applies && changes.clock ? changes.clock : undefined;
  const paused = applies && changes.paused !== undefined ? changes.paused : current.paused;
  const pauseReason = applies ? (changes.pauseReason ?? current.pauseReason) : current.pauseReason;
  const { pauseReason: _previous, ...rest } = current;
  const updated: StudySession = {
    ...rest,
    notes,
    workSecondsAccumulated: Math.max(
      current.workSecondsAccumulated,
      changes.workSecondsAccumulated ?? 0,
    ),
    pomodoroPhase: clock?.phase ?? current.pomodoroPhase,
    pomodoroCycle: clock?.cycle ?? current.pomodoroCycle,
    phaseRemainingSeconds: clock?.remainingSeconds ?? current.phaseRemainingSeconds,
    paused,
    ...(paused && pauseReason ? { pauseReason } : {}),
    clientUpdatedAt: changes.clientUpdatedAt,
    revision: current.revision + 1,
    lastSaveKey: request.key,
    ...(request.takeOver ? { ownerTabId: request.tabId } : {}),
  };
  const notesKept =
    isStaleTakeOver && changes.notes !== undefined && changes.notes !== current.notes;
  return { updated, notesKept };
}

export function applyNotesPatch(current: StudySession, patch: NotesPatch): StudySession {
  const isOlder =
    current.clientUpdatedAt !== undefined &&
    Date.parse(patch.clientUpdatedAt) < Date.parse(current.clientUpdatedAt);
  return {
    ...current,
    notes: !isOlder && patch.notes !== undefined ? patch.notes : current.notes,
    clientUpdatedAt: isOlder ? current.clientUpdatedAt : patch.clientUpdatedAt,
    workSecondsAccumulated: Math.max(
      current.workSecondsAccumulated,
      patch.workSecondsAccumulated ?? 0,
    ),
  };
}

type Item = Record<string, unknown>;

/** The C5 item of a CLOSED# record (or of a session read by the backfill). */
function toCompleted(item: Item): CompletedSession {
  return {
    sessionId: String(item.sessionId),
    closedLocalDay: String(item.closedLocalDay),
    goalMet: item.goalMet === true,
    closedAt: String(item.closedAt),
  };
}

/** The CLOSED# record of a completed session. */
function closedRecord(session: CompletedSession): Item {
  return {
    PK: USER_PK,
    SK: closedSk(session.closedLocalDay, session.closedAt, session.sessionId),
    type: ItemType.ClosedSession,
    sessionId: session.sessionId,
    closedLocalDay: session.closedLocalDay,
    goalMet: session.goalMet,
    closedAt: session.closedAt,
  };
}

const CLOSED_FIELDS = 'sessionId, closedLocalDay, goalMet, closedAt';

export function createSessionsRepo(db: Db, options: SessionsRepoOptions = {}): SessionsRepo {
  const log = options.log ?? (() => undefined);
  const now = options.now ?? (() => Date.now());
  /** Set once this process saw PROGRESS_BACKFILLED, so later reads skip that GetItem. */
  let backfilled = false;

  /** Every page of one query (NFR5.14: more than one page is read to the end). */
  async function queryAll(input: Omit<ConstructorParameters<typeof QueryCommand>[0], 'TableName'>) {
    const items: Item[] = [];
    let startKey: Item | undefined;
    do {
      const page: QueryCommandOutput = await call(() =>
        db.client.send(
          new QueryCommand({
            ...input,
            TableName: db.tableName,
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

  /**
   * NFR2.20: writes the CLOSED# record of every completed session that lacks one, reading the
   * sessions with a projection (never the notes). Each Put only writes when the record does not
   * exist, so a repeated or concurrent backfill does no harm. The marker goes last.
   */
  async function backfill(): Promise<void> {
    const sessions = await queryAll({
      KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
      ProjectionExpression: 'sessionId, #status, closedLocalDay, goalMet, closedAt',
      ExpressionAttributeNames: { '#status': 'status' },
      ExpressionAttributeValues: { ':pk': USER_PK, ':prefix': SESSION_PREFIX },
    });
    let recordsWritten = 0;
    for (const item of sessions) {
      if (item.status !== 'completed') continue;
      if (typeof item.closedLocalDay !== 'string' || typeof item.closedAt !== 'string') continue;
      try {
        await call(
          () =>
            db.client.send(
              new PutCommand({
                TableName: db.tableName,
                Item: closedRecord(toCompleted(item)),
                ConditionExpression: 'attribute_not_exists(PK)',
              }),
            ),
          ['CLOSED_EXISTS'],
        );
        recordsWritten += 1;
      } catch (error) {
        if (!(error instanceof ConditionFailedError)) throw error;
      }
    }
    await call(() =>
      db.client.send(
        new PutCommand({
          TableName: db.tableName,
          Item: {
            PK: USER_PK,
            SK: PROGRESS_BACKFILLED_SK,
            type: ItemType.ProgressBackfilled,
            backfilledAt: new Date(now()).toISOString(),
          },
        }),
      ),
    );
    log({ operation: BACKFILL_OPERATION, recordsWritten });
  }

  async function ensureBackfilled(): Promise<void> {
    if (backfilled) return;
    const marker = await getItem(PROGRESS_BACKFILLED_SK);
    if (!marker) await backfill();
    backfilled = true;
  }

  const getItem = async (sk: string) =>
    (
      await call(() =>
        db.client.send(
          new GetCommand({
            TableName: db.tableName,
            Key: { PK: USER_PK, SK: sk },
            ConsistentRead: true,
          }),
        ),
      )
    ).Item;

  const getBySk = async (sk: string): Promise<StoredSession | null> => {
    const item = await getItem(sk);
    if (!item || item.type !== ItemType.Session) return null;
    return { session: normalizeSession(stripKeys<StudySession>(item)), sessionSk: sk };
  };

  /** Step 5: one UpdateItem, conditioned on the revision read and on the session being active. */
  const writeAutosave = async (sessionSk: string, read: StudySession, updated: StudySession) => {
    const sets = [
      'notes = :notes',
      'workSecondsAccumulated = :w',
      'pomodoroPhase = :phase',
      'pomodoroCycle = :cycle',
      'phaseRemainingSeconds = :remaining',
      'paused = :paused',
      'clientUpdatedAt = :at',
      'revision = :next',
      'lastSaveKey = :key',
    ];
    const values: Record<string, unknown> = {
      ':notes': updated.notes,
      ':w': updated.workSecondsAccumulated,
      ':phase': updated.pomodoroPhase,
      ':cycle': updated.pomodoroCycle,
      ':remaining': updated.phaseRemainingSeconds,
      ':paused': updated.paused,
      ':at': updated.clientUpdatedAt,
      ':next': updated.revision,
      ':key': updated.lastSaveKey,
      ':active': 'active',
    };
    if (updated.pauseReason) {
      sets.push('pauseReason = :reason');
      values[':reason'] = updated.pauseReason;
    }
    if (updated.ownerTabId !== read.ownerTabId) {
      sets.push('ownerTabId = :tab');
      values[':tab'] = updated.ownerTabId;
    }
    // NFR9.5: a session stored before U3 has no revision attribute and is read as revision 0.
    const isLegacy = (read as Partial<StudySession>).revision === undefined;
    const revisionCondition = isLegacy ? 'attribute_not_exists(revision)' : 'revision = :read';
    if (!isLegacy) values[':read'] = read.revision;
    await call(() =>
      db.client.send(
        new UpdateCommand({
          TableName: db.tableName,
          Key: { PK: USER_PK, SK: sessionSk },
          UpdateExpression:
            `SET ${sets.join(', ')}` + (updated.pauseReason ? '' : ' REMOVE pauseReason'),
          ConditionExpression: `#status = :active AND ${revisionCondition}`,
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: values,
        }),
      ),
    );
  };

  /** The stored item without defaults, to know whether `revision` exists (NFR9.5). */
  const readRaw = async (sessionSk: string): Promise<StudySession | null> => {
    const item = await getItem(sessionSk);
    if (!item || item.type !== ItemType.Session) return null;
    return stripKeys<StudySession>(item);
  };

  const repo: SessionsRepo = {
    async getActiveSession() {
      const pointer = await getItem(ACTIVE_SESSION_SK);
      const sk = pointer?.sessionSk;
      if (typeof sk !== 'string') return null;
      return getBySk(sk);
    },

    async findSessionById(sessionId) {
      const active = await repo.getActiveSession();
      if (active?.session.sessionId === sessionId) return active;
      const result = await call(() =>
        db.client.send(
          new QueryCommand({
            TableName: db.tableName,
            KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
            FilterExpression: 'sessionId = :id',
            ExpressionAttributeValues: {
              ':pk': USER_PK,
              ':prefix': SESSION_PREFIX,
              ':id': sessionId,
            },
            ScanIndexForward: false,
            Limit: RECENT_SESSIONS_LOOKUP,
            ConsistentRead: true,
          }),
        ),
      );
      const item = result.Items?.[0];
      if (!item) return null;
      return {
        session: normalizeSession(stripKeys<StudySession>(item)),
        sessionSk: String(item.SK),
      };
    },

    async createSession(input, idempotency) {
      // NFR2.15: owner (when the tab sent one), revision 0 and no save applied yet.
      const session = normalizeSession(input);
      const sk = buildSessionSk(session.startedAt, session.sessionId);
      const items: ReasonedItem[] = [
        {
          item: {
            Put: {
              TableName: db.tableName,
              Item: {
                PK: USER_PK,
                SK: ACTIVE_SESSION_SK,
                type: ItemType.ActiveSession,
                sessionSk: sk,
                sessionId: session.sessionId,
              },
              ConditionExpression: 'attribute_not_exists(PK)',
            },
          },
          reason: 'ACTIVE_SESSION_EXISTS',
        },
        {
          item: {
            Put: {
              TableName: db.tableName,
              Item: { PK: USER_PK, SK: sk, type: ItemType.Session, ...session },
              ConditionExpression: 'attribute_not_exists(PK)',
            },
          },
        },
        // NFR2.10 (U2): the session starts only while its goal is still the active one, so it
        // can never cross a goal change or a finish running at the same time.
        {
          item: {
            ConditionCheck: {
              TableName: db.tableName,
              Key: { PK: USER_PK, SK: ACTIVE_GOAL_SK },
              ConditionExpression: 'goalId = :goal',
              ExpressionAttributeValues: { ':goal': session.goalId },
            },
          },
          reason: 'GOAL_CHANGED',
        },
        {
          item: {
            ConditionCheck: {
              TableName: db.tableName,
              Key: { PK: USER_PK, SK: goalSk(session.goalId) },
              ConditionExpression: '#status = :active',
              ExpressionAttributeNames: { '#status': 'status' },
              ExpressionAttributeValues: { ':active': 'active' },
            },
          },
          reason: 'GOAL_CHANGED',
        },
      ];
      if (idempotency) items.push(idempotency);
      await runTransaction(db, items);
      return { session, sessionSk: sk };
    },

    async updateNotes(sessionSk, patch, buildIdempotency) {
      for (let attempt = 1; ; attempt += 1) {
        const stored = await getBySk(sessionSk);
        if (!stored) throw new ConditionFailedError('SESSION_NOT_ACTIVE');
        const current = stored.session;
        if (current.status !== 'active') throw new ConditionFailedError('SESSION_NOT_ACTIVE');
        const updated = applyNotesPatch(current, patch);
        const items: ReasonedItem[] = [
          {
            item: {
              Update: {
                TableName: db.tableName,
                Key: { PK: USER_PK, SK: sessionSk },
                UpdateExpression:
                  'SET notes = :notes, clientUpdatedAt = :at, workSecondsAccumulated = :w',
                // Optimistic lock on the value read, so the stored time never goes down.
                ConditionExpression: '#status = :active AND workSecondsAccumulated = :current',
                ExpressionAttributeNames: { '#status': 'status' },
                ExpressionAttributeValues: {
                  ':notes': updated.notes,
                  ':at': updated.clientUpdatedAt,
                  ':w': updated.workSecondsAccumulated,
                  ':active': 'active',
                  ':current': current.workSecondsAccumulated,
                },
              },
            },
            reason: 'SESSION_CHANGED',
          },
        ];
        if (buildIdempotency) items.push(buildIdempotency(updated));
        try {
          await runTransaction(db, items);
          return updated;
        } catch (error) {
          const changed =
            error instanceof ConditionFailedError && error.reason === 'SESSION_CHANGED';
          if (!changed || attempt >= MAX_OPTIMISTIC_ATTEMPTS) throw error;
        }
      }
    },

    async closeSession({ sessionSk, closed, extraItems, idempotency }) {
      if (!closed.closedAt || !closed.closedLocalDay || closed.goalMet === undefined) {
        throw new Error('A closed session needs closedAt, closedLocalDay and goalMet');
      }
      const record = closedRecord({
        sessionId: closed.sessionId,
        closedLocalDay: closed.closedLocalDay,
        goalMet: closed.goalMet,
        closedAt: closed.closedAt,
      });
      const items: ReasonedItem[] = [
        {
          item: {
            Update: {
              TableName: db.tableName,
              Key: { PK: USER_PK, SK: sessionSk },
              UpdateExpression:
                'SET #status = :completed, closedAt = :closedAt, closedLocalDay = :day, ' +
                'closingNote = :note, goalMet = :goalMet, ' +
                'workSecondsAccumulated = :w, completedMilestoneIds = :ids',
              ConditionExpression: '#status = :active',
              ExpressionAttributeNames: { '#status': 'status' },
              ExpressionAttributeValues: {
                ':completed': 'completed',
                ':active': 'active',
                ':closedAt': closed.closedAt,
                ':day': closed.closedLocalDay,
                ':note': closed.closingNote,
                ':goalMet': closed.goalMet,
                ':w': closed.workSecondsAccumulated,
                ':ids': closed.completedMilestoneIds,
              },
            },
          },
          reason: 'SESSION_NOT_ACTIVE',
        },
        {
          item: {
            Delete: {
              TableName: db.tableName,
              Key: { PK: USER_PK, SK: ACTIVE_SESSION_SK },
              ConditionExpression: 'sessionId = :id',
              ExpressionAttributeValues: { ':id': closed.sessionId },
            },
          },
          reason: 'SESSION_NOT_ACTIVE',
        },
        {
          item: {
            Put: {
              TableName: db.tableName,
              Item: {
                PK: USER_PK,
                SK: LAST_CLOSED_SK,
                type: ItemType.LastClosed,
                closingNote: closed.closingNote,
                closedAt: closed.closedAt,
                sessionId: closed.sessionId,
              },
            },
          },
        },
        // U4 (NFR2.18): the record Progress reads, in the same transaction; never two per session.
        {
          item: {
            Put: {
              TableName: db.tableName,
              Item: record,
              ConditionExpression: 'attribute_not_exists(PK)',
            },
          },
          reason: 'CLOSED_EXISTS',
        },
        ...extraItems,
      ];
      if (idempotency) items.push(idempotency);
      if (items.length > MAX_CLOSE_TRANSACTION_ITEMS) {
        throw new Error(`Close transaction has ${items.length} items`);
      }
      await runTransaction(db, items);
    },

    async listCompletedSessions({ fromDay, toDay }) {
      await ensureBackfilled();
      const items = await queryAll({
        KeyConditionExpression: 'PK = :pk AND SK BETWEEN :from AND :to',
        ProjectionExpression: CLOSED_FIELDS,
        ExpressionAttributeValues: {
          ':pk': USER_PK,
          ':from': fromDay ? closedFromSk(fromDay) : CLOSED_PREFIX,
          ':to': closedToSk(toDay),
        },
      });
      return items.map(toCompleted);
    },

    async getLastClosed() {
      const item = await getItem(LAST_CLOSED_SK);
      if (!item) return null;
      return {
        closingNote: String(item.closingNote),
        closedAt: String(item.closedAt),
        sessionId: String(item.sessionId),
      };
    },

    async autosave(request) {
      for (let attempt = 1; ; attempt += 1) {
        // 1. Strong read.
        const raw = await readRaw(request.sessionSk);
        if (!raw) throw new SessionConflictError('SESSION_NOT_ACTIVE', null);
        const current = normalizeSession(raw);
        // 2. Replay: that save was already applied; answer the current state, write nothing.
        if (current.lastSaveKey && current.lastSaveKey === request.key) {
          return { session: current, notesKept: false, replayed: true };
        }
        // 3. Classify.
        const rejection = classifyAutosave(current, request);
        if (rejection) throw new SessionConflictError(rejection, current);
        // 4. Compute and 5. write.
        const { updated, notesKept } = computeAutosave(current, request);
        try {
          await writeAutosave(request.sessionSk, raw, updated);
          return { session: updated, notesKept, replayed: false };
        } catch (error) {
          if (!(error instanceof ConditionFailedError)) throw error;
          // Someone wrote between the read and the write: back to step 1 once, then CONFLICT.
          if (attempt >= MAX_OPTIMISTIC_ATTEMPTS) {
            const latest = await getBySk(request.sessionSk);
            throw new SessionConflictError('CONFLICT', latest?.session ?? null);
          }
        }
      }
    },

    async discardSession({ sessionSk, sessionId, discardedAt, idempotency }) {
      const items: ReasonedItem[] = [
        {
          item: {
            Update: {
              TableName: db.tableName,
              Key: { PK: USER_PK, SK: sessionSk },
              UpdateExpression: 'SET #status = :discarded, discardedAt = :at',
              ConditionExpression: '#status = :active',
              ExpressionAttributeNames: { '#status': 'status' },
              ExpressionAttributeValues: {
                ':discarded': 'discarded',
                ':active': 'active',
                ':at': discardedAt,
              },
            },
          },
          reason: 'SESSION_NOT_ACTIVE',
        },
        {
          item: {
            Delete: {
              TableName: db.tableName,
              Key: { PK: USER_PK, SK: ACTIVE_SESSION_SK },
              ConditionExpression: 'sessionId = :id',
              ExpressionAttributeValues: { ':id': sessionId },
            },
          },
          reason: 'SESSION_NOT_ACTIVE',
        },
      ];
      if (idempotency) items.push(idempotency);
      await runTransaction(db, items);
    },
  };
  return repo;
}
