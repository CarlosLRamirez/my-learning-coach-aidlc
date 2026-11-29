// Idempotency-Key handling (NFR2.4, BR3.7):
// - same key and same body  -> the stored response is returned, nothing is written again;
// - same key and other body -> 409;
// - new or expired key      -> the write runs and stores its response in the same transaction.
import { createHash } from 'node:crypto';
import { ConditionFailedError } from '../repo/db';
import type { IdempotencyRepo } from '../repo/idempotencyRepo';
import { conflict } from '../http/errors';
import type { Clock, IdempotencyItemBuilder, ServiceResponse } from './types';

export const KEY_REUSED_MESSAGE = 'Esta operación ya se envió con otros datos. Recarga la página.';

/** JSON with object keys sorted, so the hash does not depend on field order. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => entry !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([name, entry]) => `${JSON.stringify(name)}:${stableStringify(entry)}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export function hashBody(body: unknown): string {
  return createHash('sha256').update(stableStringify(body)).digest('hex');
}

export interface IdempotencyService {
  /**
   * Runs `write` at most once per key: replays the stored response, refuses a reused key
   * with another body, and resolves the race of two concurrent sends of the same key.
   */
  execute(
    key: string,
    route: string,
    body: unknown,
    write: (builder: IdempotencyItemBuilder) => Promise<ServiceResponse>,
  ): Promise<ServiceResponse>;
}

export function createIdempotencyService(repo: IdempotencyRepo, clock: Clock): IdempotencyService {
  async function replay(key: string, route: string, bodyHash: string) {
    const record = await repo.get(key, clock.now());
    if (!record) return null;
    if (record.route !== route || record.bodyHash !== bodyHash) {
      throw conflict('IDEMPOTENCY_KEY_REUSED', KEY_REUSED_MESSAGE);
    }
    return record.response;
  }

  return {
    async execute(key, route, body, write) {
      const bodyHash = hashBody(body);
      const stored = await replay(key, route, bodyHash);
      if (stored) return stored;
      const builder: IdempotencyItemBuilder = (response) =>
        repo.buildPut({ key, route, bodyHash, response }, clock.now());
      try {
        return await write(builder);
      } catch (error) {
        const raced =
          error instanceof ConditionFailedError && error.reason === 'IDEMPOTENCY_KEY_IN_USE';
        if (!raced) throw error;
        const winner = await replay(key, route, bodyHash);
        if (winner) return winner;
        throw conflict('IDEMPOTENCY_KEY_REUSED', KEY_REUSED_MESSAGE);
      }
    },
  };
}
