// U4 data access against DynamoDB Local (reliability-design.md, NFR2.18, NFR2.20, NFR3.11,
// NFR5.14; plan, points 1 and 2): the CLOSED# record written inside the close transaction, the
// strong read right after closing, the local-day range, the 2,000-session read without notes,
// the idempotent backfill, discarded sessions and the reading of every page.
import { afterAll, describe, expect, inject, it, vi } from 'vitest';
import {
  BatchWriteCommand,
  DeleteCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import type { StudySession } from '../../src/domain/entities';
import {
  CLOSED_PREFIX,
  ItemType,
  PROGRESS_BACKFILLED_SK,
  USER_PK,
  closedSk,
  sessionSk,
} from '../../src/domain/keys';
import { ConditionFailedError, createDb, type Db } from '../../src/repo/db';
import { createGoalsRepo } from '../../src/repo/goalsRepo';
import { BACKFILL_OPERATION, createSessionsRepo } from '../../src/repo/sessionsRepo';
import { createSessionsService } from '../../src/services/sessionsService';
import {
  FIXED_NOW,
  buildActiveSession,
  buildSessionHistory,
  localInstant,
  seedSessionGoal,
} from '../fixtures';
import { createDocClientFor, createTestTable, deleteTestTable } from './table';

const endpoint = inject('dynamoEndpoint');
const tables: string[] = [];

afterAll(async () => {
  await Promise.all(tables.map((table) => deleteTestTable(endpoint, table)));
});

async function freshDb(): Promise<Db> {
  const tableName = await createTestTable(endpoint);
  tables.push(tableName);
  return createDb({ tableName, client: createDocClientFor(endpoint) });
}

async function setup() {
  const db = await freshDb();
  const goalsRepo = createGoalsRepo(db);
  await seedSessionGoal(goalsRepo);
  const log = vi.fn();
  const repo = createSessionsRepo(db, { log, now: () => FIXED_NOW });
  let counter = 0;
  const service = createSessionsService({
    sessionsRepo: repo,
    goals: goalsRepo,
    clock: { now: () => FIXED_NOW + counter * 60_000 },
    newId: () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`,
  });
  return { db, repo, service, log };
}

async function batchPut(db: Db, items: Record<string, unknown>[]) {
  for (let index = 0; index < items.length; index += 25) {
    const chunk = items.slice(index, index + 25);
    await db.client.send(
      new BatchWriteCommand({
        RequestItems: { [db.tableName]: chunk.map((Item) => ({ PutRequest: { Item } })) },
      }),
    );
  }
}

async function closedRecords(db: Db) {
  const result = await db.client.send(
    new QueryCommand({
      TableName: db.tableName,
      KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
      ExpressionAttributeValues: { ':pk': USER_PK, ':prefix': CLOSED_PREFIX },
      ConsistentRead: true,
    }),
  );
  return result.Items ?? [];
}

const markerItem = () => ({
  PK: USER_PK,
  SK: PROGRESS_BACKFILLED_SK,
  type: ItemType.ProgressBackfilled,
  backfilledAt: new Date(FIXED_NOW).toISOString(),
});

const sessionItem = (session: StudySession) => ({
  PK: USER_PK,
  SK: sessionSk(session.startedAt, session.sessionId),
  type: ItemType.Session,
  ...session,
});

/** Counts the Query calls of `db` and the bytes of the items they return. */
function spyOnQueries(db: Db) {
  const stats = { queries: 0, bytes: 0, sawNotes: false };
  const send = db.client.send.bind(db.client) as (command: unknown) => Promise<unknown>;
  vi.spyOn(db.client, 'send').mockImplementation((async (command: unknown) => {
    const output = (await send(command)) as { Items?: Record<string, unknown>[] };
    if (command instanceof QueryCommand) {
      stats.queries += 1;
      stats.bytes += Buffer.byteLength(JSON.stringify(output.Items ?? []));
      stats.sawNotes ||= (output.Items ?? []).some((item) => 'notes' in item);
    }
    return output;
  }) as never);
  return stats;
}

const closeBody = (goalMet: boolean, closedLocalDay = '2026-11-27') => ({
  closingNote: 'Mañana sigo con Storage',
  goalMet,
  closedLocalDay,
  completedMilestoneIds: [],
});

describe('U4 progress data access against DynamoDB Local', () => {
  it('a session closed through the service is read right away with its closedAt (NFR2.18)', async () => {
    const { repo, service } = await setup();
    const started = (await service.startSession({ todayGoal: 'Lab de Storage' }))
      .body as StudySession;
    const closed = (await service.closeSession(started.sessionId, closeBody(true)))
      .body as StudySession;

    const sessions = await repo.listCompletedSessions({ toDay: '2026-11-27' });
    expect(sessions).toEqual([
      {
        sessionId: started.sessionId,
        closedLocalDay: '2026-11-27',
        goalMet: true,
        closedAt: closed.closedAt,
      },
    ]);
  });

  it('a repeated close never writes a second record; an existing record fails as CLOSED_EXISTS', async () => {
    const { db, repo, service } = await setup();
    const started = (await service.startSession({ todayGoal: 'Lab' })).body as StudySession;
    await service.closeSession(started.sessionId, closeBody(true));
    const again = await service.closeSession(started.sessionId, closeBody(false));
    expect((again.body as StudySession).goalMet).toBe(true); // BR3.7: the same closed session
    expect(await closedRecords(db)).toHaveLength(1);

    // A record that already exists (without a repeated key) makes the whole close fail.
    const active = buildActiveSession({ sessionId: 'session-with-record' });
    const { sessionSk: activeSk } = await repo.createSession(active);
    const closedAt = new Date(FIXED_NOW + 3_600_000).toISOString();
    await db.client.send(
      new PutCommand({
        TableName: db.tableName,
        Item: { PK: USER_PK, SK: closedSk('2026-11-27', closedAt, active.sessionId) },
      }),
    );
    const failure = await repo
      .closeSession({
        sessionSk: activeSk,
        closed: {
          ...active,
          status: 'completed',
          closedAt,
          closedLocalDay: '2026-11-27',
          closingNote: 'Nota',
          goalMet: true,
        },
        extraItems: [],
      })
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ConditionFailedError);
    expect((failure as ConditionFailedError).reason).toBe('CLOSED_EXISTS');
    expect((await repo.getActiveSession())?.session.sessionId).toBe(active.sessionId);
  });

  it('ranges by local day in a time zone east of UTC (Asia/Tokyo)', async () => {
    const db = await freshDb();
    // 08:00 in Tokyo on the 27th is 23:00 UTC on the 26th: the local day decides.
    const history = buildSessionHistory(
      [
        { day: '2026-11-26', time: '21:00' },
        { day: '2026-11-27', time: '08:00' },
        { day: '2026-11-28', time: '07:30' },
      ],
      'Asia/Tokyo',
    );
    expect(history[1]?.closedAt).toBe(localInstant('2026-11-27', '08:00', 'Asia/Tokyo'));
    expect(history[1]?.closedAt?.startsWith('2026-11-26T23:00')).toBe(true);
    await batchPut(db, [
      markerItem(),
      ...history.map((session) => ({
        PK: USER_PK,
        SK: closedSk(session.closedLocalDay!, session.closedAt!, session.sessionId),
        type: ItemType.ClosedSession,
        sessionId: session.sessionId,
        closedLocalDay: session.closedLocalDay,
        goalMet: true,
        closedAt: session.closedAt,
      })),
    ]);
    const repo = createSessionsRepo(db);

    const onlyThe27th = await repo.listCompletedSessions({
      fromDay: '2026-11-27',
      toDay: '2026-11-27',
    });
    expect(onlyThe27th.map((session) => session.closedLocalDay)).toEqual(['2026-11-27']);
    const upToThe27th = await repo.listCompletedSessions({ toDay: '2026-11-27' });
    expect(upToThe27th.map((session) => session.closedLocalDay)).toEqual([
      '2026-11-26',
      '2026-11-27',
    ]);
  });

  it('reads 2,000 sessions in one query without reading any note (NFR3.11, NFR5.14)', async () => {
    const db = await freshDb();
    const records = Array.from({ length: 2000 }, (_, index) => {
      const closedAt = new Date(FIXED_NOW - index * 3_600_000).toISOString();
      const sessionId = `s-${String(index).padStart(5, '0')}`;
      return {
        PK: USER_PK,
        SK: closedSk(closedAt.slice(0, 10), closedAt, sessionId),
        type: ItemType.ClosedSession,
        sessionId,
        closedLocalDay: closedAt.slice(0, 10),
        goalMet: index % 2 === 0,
        closedAt,
      };
    });
    // The sessions themselves carry long notes, which the read must never touch.
    const sessionsWithNotes = Array.from({ length: 20 }, (_, index) =>
      sessionItem(
        buildActiveSession({
          sessionId: `noted-${index}`,
          status: 'completed',
          closedAt: new Date(FIXED_NOW).toISOString(),
          closedLocalDay: '2026-11-27',
          goalMet: true,
          notes: 'x'.repeat(20_000),
        }),
      ),
    );
    await batchPut(db, [markerItem(), ...records, ...sessionsWithNotes]);
    const repo = createSessionsRepo(db);
    const stats = spyOnQueries(db);

    const sessions = await repo.listCompletedSessions({ toDay: '2026-11-28' });
    expect(sessions).toHaveLength(2000);
    expect(stats.queries).toBe(1);
    expect(stats.sawNotes).toBe(false);
    // About 120 bytes per record: far below what reading the notes would cost.
    expect(stats.bytes).toBeLessThan(2000 * 200);
  });

  it('the backfill writes the missing records and then the marker, without reading notes (NFR2.20)', async () => {
    const db = await freshDb();
    const history = buildSessionHistory([
      { day: '2026-11-24', goalMet: true },
      { day: '2026-11-25', discarded: true },
      { day: '2026-11-26', goalMet: false },
    ]).map((session) => ({ ...session, notes: 'nota larga '.repeat(500) }));
    await batchPut(db, history.map(sessionItem));
    const log = vi.fn();
    const repo = createSessionsRepo(db, { log, now: () => FIXED_NOW });
    const stats = spyOnQueries(db);

    const sessions = await repo.listCompletedSessions({ toDay: '2026-11-27' });
    expect(sessions.map((session) => [session.closedLocalDay, session.goalMet])).toEqual([
      ['2026-11-24', true],
      ['2026-11-26', false],
    ]);
    expect(stats.sawNotes).toBe(false);
    expect(await closedRecords(db)).toHaveLength(2);
    const marker = await db.client.send(
      new GetCommand({ TableName: db.tableName, Key: { PK: USER_PK, SK: PROGRESS_BACKFILLED_SK } }),
    );
    expect(marker.Item?.backfilledAt).toBe(new Date(FIXED_NOW).toISOString());
    expect(log).toHaveBeenCalledWith({ operation: BACKFILL_OPERATION, recordsWritten: 2 });

    // With the marker in place, a later read does not backfill again.
    log.mockClear();
    await createSessionsRepo(db, { log }).listCompletedSessions({ toDay: '2026-11-27' });
    expect(log).not.toHaveBeenCalled();
  });

  it('a second backfill at the same time, or after the marker is lost, does no harm', async () => {
    const db = await freshDb();
    const history = buildSessionHistory([
      { day: '2026-11-20' },
      { day: '2026-11-21' },
      { day: '2026-11-22' },
    ]);
    await batchPut(db, history.map(sessionItem));
    const first = vi.fn();
    const second = vi.fn();

    const [a, b] = await Promise.all([
      createSessionsRepo(db, { log: first }).listCompletedSessions({ toDay: '2026-11-27' }),
      createSessionsRepo(db, { log: second }).listCompletedSessions({ toDay: '2026-11-27' }),
    ]);
    expect(a).toHaveLength(3);
    expect(b).toEqual(a);
    expect(await closedRecords(db)).toHaveLength(3);

    await db.client.send(
      new DeleteCommand({
        TableName: db.tableName,
        Key: { PK: USER_PK, SK: PROGRESS_BACKFILLED_SK },
      }),
    );
    const third = vi.fn();
    const again = await createSessionsRepo(db, { log: third }).listCompletedSessions({
      toDay: '2026-11-27',
    });
    expect(again).toEqual(a);
    expect(await closedRecords(db)).toHaveLength(3);
    expect(third).toHaveBeenCalledWith({ operation: BACKFILL_OPERATION, recordsWritten: 0 });
  });

  it('discarded sessions never appear (BR14.2)', async () => {
    const { repo, service } = await setup();
    const discarded = (await service.startSession({ todayGoal: 'Descartada' }))
      .body as StudySession;
    await service.discard(discarded.sessionId);
    const kept = (await service.startSession({ todayGoal: 'Completada' })).body as StudySession;
    await service.closeSession(kept.sessionId, closeBody(false));

    const sessions = await repo.listCompletedSessions({ toDay: '2026-11-27' });
    expect(sessions.map((session) => session.sessionId)).toEqual([kept.sessionId]);
  });

  it('reads every page when the records do not fit in one (NFR5.14)', async () => {
    const db = await freshDb();
    // Six records of ~300 KB exceed the 1 MB a query page reads.
    const records = Array.from({ length: 6 }, (_, index) => {
      const closedAt = new Date(FIXED_NOW - index * 86_400_000).toISOString();
      return {
        PK: USER_PK,
        SK: closedSk(closedAt.slice(0, 10), closedAt, `big-${index}`),
        type: ItemType.ClosedSession,
        sessionId: `big-${index}`,
        closedLocalDay: closedAt.slice(0, 10),
        goalMet: true,
        closedAt,
        padding: 'p'.repeat(300_000),
      };
    });
    await batchPut(db, [markerItem()]);
    for (const record of records) {
      await db.client.send(new PutCommand({ TableName: db.tableName, Item: record }));
    }
    const repo = createSessionsRepo(db);
    const stats = spyOnQueries(db);

    const sessions = await repo.listCompletedSessions({ toDay: '2026-11-28' });
    expect(sessions).toHaveLength(6);
    expect(stats.queries).toBeGreaterThan(1);
    expect(sessions.every((session) => !('padding' in session))).toBe(true);
  });
});
