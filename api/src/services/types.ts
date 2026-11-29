import type { ReasonedItem } from '../repo/db';
import type { StoredResponse } from '../repo/idempotencyRepo';

/** What a service operation answers: an HTTP status and a JSON body. */
export type ServiceResponse = StoredResponse;

/**
 * Builds the idempotency record of a write from the response it is about to give, so the
 * record goes into the same transaction as the write (NFR2.4). Absent on reads.
 */
export type IdempotencyItemBuilder = (response: ServiceResponse) => ReasonedItem;

export interface Clock {
  /** Current instant in epoch milliseconds. */
  now(): number;
}

export type IdGenerator = () => string;
