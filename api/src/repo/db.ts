// DynamoDB Document client and typed errors for the data-access layer.
// TABLE_NAME comes from the environment; DYNAMODB_ENDPOINT is only set by tests (DynamoDB Local).
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  TransactWriteCommand,
  type TransactWriteCommandInput,
} from '@aws-sdk/lib-dynamodb';

export type TransactItem = NonNullable<TransactWriteCommandInput['TransactItems']>[number];

/** Why a conditional write was rejected; repositories name each condition they set. */
export type ConflictReason =
  | 'ACTIVE_GOAL_EXISTS'
  | 'ACTIVE_SESSION_EXISTS'
  | 'SESSION_NOT_ACTIVE'
  | 'SESSION_CHANGED'
  | 'IDEMPOTENCY_KEY_IN_USE'
  | 'MILESTONE_NOT_IN_GOAL'
  | 'CONDITION_FAILED'
  // U2 (reliability-design.md, "Errores de transacción"): one reason per guarded item.
  | 'ACTIVE_SESSION'
  | 'GOAL_NOT_EDITABLE'
  | 'MILESTONES_PENDING'
  | 'LIMIT_REACHED'
  | 'GOAL_CHANGED'
  | 'LAST_MILESTONE'
  | 'ITEM_NOT_FOUND'
  /** The goal item guards both its status and a counter; the repository resolves which. */
  | 'GOAL_GUARD'
  /** The progress copied to the waiting index is stale; the service reads again once. */
  | 'SNAPSHOT_STALE'
  /** Another transaction kept conflicting after the retries. */
  | 'CONFLICT'
  // U3 (reliability-design.md, PATCH algorithm): another tab owns the session, or the tab
  // knows an older revision.
  | 'SESSION_TAKEN'
  | 'REVISION_STALE'
  // U4 (monitoring-design.md): the CLOSED# record of the session already existed at close time.
  | 'CLOSED_EXISTS';

/** A condition of the write did not hold: nothing was written (recoverable, maps to 409). */
export class ConditionFailedError extends Error {
  override readonly name = 'ConditionFailedError';
  constructor(readonly reason: ConflictReason) {
    super(`Conditional write rejected: ${reason}`);
  }
}

/** Another transaction touched the same items at the same time (recoverable: retried). */
export class TransactionConflictError extends Error {
  override readonly name = 'TransactionConflictError';
}

/** The table could not be reached or failed (maps to 500; the browser retries 5xx). */
export class InfrastructureError extends Error {
  override readonly name = 'InfrastructureError';
}

export interface Db {
  client: DynamoDBDocumentClient;
  tableName: string;
}

export interface DbOptions {
  tableName?: string | undefined;
  endpoint?: string | undefined;
  client?: DynamoDBDocumentClient;
}

export function createDb(options: DbOptions = {}): Db {
  const tableName = options.tableName ?? process.env.TABLE_NAME;
  if (!tableName) {
    throw new Error('TABLE_NAME is not configured');
  }
  if (options.client) {
    return { client: options.client, tableName };
  }
  const endpoint = options.endpoint ?? process.env.DYNAMODB_ENDPOINT;
  const raw = new DynamoDBClient(endpoint ? { endpoint } : {});
  const client = DynamoDBDocumentClient.from(raw, {
    marshallOptions: { removeUndefinedValues: true },
  });
  return { client, tableName };
}

interface AwsErrorShape {
  name?: string;
  CancellationReasons?: { Code?: string }[];
}

/**
 * Converts an AWS SDK error into a typed error. `reasons[i]` names the condition of the
 * i-th transaction item (or of the single conditional operation when there is one item).
 */
export function mapAwsError(error: unknown, reasons: readonly ConflictReason[] = []): Error {
  if (
    error instanceof ConditionFailedError ||
    error instanceof InfrastructureError ||
    error instanceof TransactionConflictError
  ) {
    return error;
  }
  const aws = (error ?? {}) as AwsErrorShape;
  if (aws.name === 'ConditionalCheckFailedException') {
    return new ConditionFailedError(reasons[0] ?? 'CONDITION_FAILED');
  }
  if (aws.name === 'TransactionConflictException') {
    return new TransactionConflictError('DynamoDB transaction conflict', { cause: error });
  }
  if (aws.name === 'TransactionCanceledException') {
    const cancellation = aws.CancellationReasons ?? [];
    const failed = cancellation.findIndex((reason) => reason.Code === 'ConditionalCheckFailed');
    if (failed >= 0) {
      return new ConditionFailedError(reasons[failed] ?? 'CONDITION_FAILED');
    }
    if (cancellation.some((reason) => reason.Code === 'TransactionConflict')) {
      return new TransactionConflictError('DynamoDB transaction conflict', { cause: error });
    }
  }
  return new InfrastructureError(`DynamoDB request failed: ${aws.name ?? 'UnknownError'}`, {
    cause: error,
  });
}

/** Runs one DynamoDB call and converts its failure into a typed error. */
export async function call<T>(
  operation: () => Promise<T>,
  reasons: readonly ConflictReason[] = [],
): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throw mapAwsError(error, reasons);
  }
}

export interface ReasonedItem {
  item: TransactItem;
  reason?: ConflictReason;
}

/** One atomic transaction: every item is written, or none is (NFR2.3). */
export async function transactWrite(db: Db, items: readonly ReasonedItem[]): Promise<void> {
  if (items.length === 0) return;
  const reasons = items.map((entry) => entry.reason ?? 'CONDITION_FAILED');
  await call(
    () =>
      db.client.send(new TransactWriteCommand({ TransactItems: items.map((entry) => entry.item) })),
    reasons,
  );
}

/** Removes the key and type attributes from a stored item. */
export function stripKeys<T>(item: Record<string, unknown>): T {
  const { PK: _pk, SK: _sk, type: _type, ...rest } = item;
  return rest as T;
}
