// Cancelled transactions (reliability-design.md, "Errores de transacción"; NFR8.8, NFR8.9):
// - a failed condition becomes a ConditionFailedError whose reason names the guarded item, and
//   that reason maps to the business `code` of the 409;
// - a conflict with another transaction in flight is retried up to 2 times after a short wait,
//   then answered as 409 CONFLICT; it never becomes a 5xx.
import {
  ConditionFailedError,
  TransactionConflictError,
  transactWrite,
  type ConflictReason,
  type Db,
  type ReasonedItem,
} from './db';

export const RULE_CODES = [
  'ACTIVE_SESSION',
  'GOAL_NOT_EDITABLE',
  'MILESTONES_PENDING',
  'LIMIT_REACHED',
  'GOAL_CHANGED',
  'LAST_MILESTONE',
  'CONFLICT',
] as const;

export type RuleCode = (typeof RULE_CODES)[number];

/** Default text of each rule rejection; services may give a more precise one. */
export const RULE_MESSAGES: Record<RuleCode, string> = {
  ACTIVE_SESSION: 'Termina o descarta la sesión activa antes de cambiar de meta.',
  GOAL_NOT_EDITABLE: 'Solo puedes cambiar la meta activa.',
  MILESTONES_PENDING: 'Aún quedan hitos pendientes. Complétalos para terminar la meta.',
  LIMIT_REACHED: 'Llegaste al máximo de elementos de esta lista.',
  GOAL_CHANGED: 'Tu meta activa cambió. Recarga e intenta de nuevo.',
  LAST_MILESTONE: 'La meta necesita al menos un hito',
  CONFLICT: 'Los datos cambiaron. Recarga e intenta de nuevo.',
};

const RULE_CODE_SET: ReadonlySet<string> = new Set(RULE_CODES);

/** The business code of a cancellation reason, or null when the reason is not a rule. */
export function ruleCodeOf(reason: ConflictReason): RuleCode | null {
  if (reason === 'SNAPSHOT_STALE') return 'GOAL_CHANGED';
  return RULE_CODE_SET.has(reason) ? (reason as RuleCode) : null;
}

export const MAX_CONFLICT_RETRIES = 2;

export interface RunOptions {
  retries?: number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * One atomic transaction (NFR2.3), retried only when another transaction conflicted with it.
 * A failed condition is never retried here: it is a decision for the caller.
 */
export async function runTransaction(
  db: Db,
  items: readonly ReasonedItem[],
  options: RunOptions = {},
): Promise<void> {
  const retries = options.retries ?? MAX_CONFLICT_RETRIES;
  const sleep = options.sleep ?? defaultSleep;
  const random = options.random ?? Math.random;
  for (let attempt = 0; ; attempt += 1) {
    try {
      await transactWrite(db, items);
      return;
    } catch (error) {
      if (!(error instanceof TransactionConflictError)) throw error;
      if (attempt >= retries) throw new ConditionFailedError('CONFLICT');
      await sleep(20 + Math.floor(random() * 60) * (attempt + 1));
    }
  }
}
