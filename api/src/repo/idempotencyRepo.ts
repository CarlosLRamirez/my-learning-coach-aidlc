// Idempotency keys (NFR2.4): `IDEMP#<key>` holds the route, a hash of the body and the
// response given. The record is written inside the same conditional transaction as the
// write it protects, so two concurrent sends of the same key cannot both write.
import { GetCommand } from '@aws-sdk/lib-dynamodb';
import { ItemType, USER_PK, idempotencySk } from '../domain/keys';
import { call, stripKeys, type Db, type ReasonedItem } from './db';

export const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60;

export interface StoredResponse {
  status: number;
  body: unknown;
}

export interface IdempotencyRecord {
  key: string;
  route: string;
  bodyHash: string;
  response: StoredResponse;
  createdAt: string;
  /** Epoch seconds; the table's TTL deletes the item some time after this instant. */
  expiresAt: number;
}

export interface IdempotencyRepo {
  get(key: string, nowMs: number): Promise<IdempotencyRecord | null>;
  buildPut(record: Omit<IdempotencyRecord, 'expiresAt' | 'createdAt'>, nowMs: number): ReasonedItem;
}

const toEpochSeconds = (ms: number) => Math.floor(ms / 1000);

export function createIdempotencyRepo(db: Db): IdempotencyRepo {
  return {
    async get(key, nowMs) {
      const result = await call(() =>
        db.client.send(
          new GetCommand({
            TableName: db.tableName,
            Key: { PK: USER_PK, SK: idempotencySk(key) },
            ConsistentRead: true,
          }),
        ),
      );
      if (!result.Item) return null;
      const record = stripKeys<IdempotencyRecord>(result.Item);
      // TTL deletion is lazy: an expired key that still exists counts as missing.
      if (record.expiresAt <= toEpochSeconds(nowMs)) return null;
      return record;
    },

    buildPut(record, nowMs) {
      const item: IdempotencyRecord & { PK: string; SK: string; type: string } = {
        PK: USER_PK,
        SK: idempotencySk(record.key),
        type: ItemType.Idempotency,
        ...record,
        createdAt: new Date(nowMs).toISOString(),
        expiresAt: toEpochSeconds(nowMs) + IDEMPOTENCY_TTL_SECONDS,
      };
      return {
        item: {
          Put: {
            TableName: db.tableName,
            Item: item,
            ConditionExpression: 'attribute_not_exists(PK) OR expiresAt <= :now',
            ExpressionAttributeValues: { ':now': toEpochSeconds(nowMs) },
          },
        },
        reason: 'IDEMPOTENCY_KEY_IN_USE',
      };
    },
  };
}
