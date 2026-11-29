// Identifiers of U2 (reliability-design.md NFR9.4, security-design.md NFR1.15):
// - milestones and sources: `<goalId>-<ULID>`, so an id of another goal is recognised without
//   reading the table;
// - waitlist interests: a ULID, so a prefix query returns them in creation order.
// A ULID is 48 bits of time in milliseconds plus 80 random bits, in Crockford base32 (26
// characters). Ids generated in the same millisecond increase the random part, so they sort.
import { randomBytes } from 'node:crypto';

const ENCODING = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const TIME_LENGTH = 10;
const RANDOM_LENGTH = 16;
export const ULID_LENGTH = TIME_LENGTH + RANDOM_LENGTH;
const ULID_PATTERN = /^[0-9A-HJKMNP-TV-Z]{26}$/;
const MAX_TIME = 2 ** 48 - 1;

function encodeTime(ms: number): string {
  if (!Number.isInteger(ms) || ms < 0 || ms > MAX_TIME) {
    throw new RangeError(`ULID time out of range: ${ms}`);
  }
  let rest = ms;
  let text = '';
  for (let index = 0; index < TIME_LENGTH; index += 1) {
    text = ENCODING.charAt(rest % 32) + text;
    rest = Math.floor(rest / 32);
  }
  return text;
}

function randomDigits(): number[] {
  return Array.from(randomBytes(RANDOM_LENGTH), (byte) => byte % 32);
}

/** Adds one to a base32 digit array; false when it overflows. */
function increment(digits: number[]): boolean {
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    const digit = digits[index] ?? 0;
    if (digit < 31) {
      digits[index] = digit + 1;
      return true;
    }
    digits[index] = 0;
  }
  return false;
}

export type UlidFactory = (nowMs?: number) => string;

/** Monotonic ULID factory: ids from one factory always sort in generation order. */
export function createUlidFactory(clock: () => number = () => Date.now()): UlidFactory {
  let lastTime = -1;
  let lastRandom: number[] = [];
  return (nowMs = clock()) => {
    if (nowMs <= lastTime && increment(lastRandom)) {
      nowMs = lastTime;
    } else {
      lastTime = nowMs;
      lastRandom = randomDigits();
    }
    return encodeTime(lastTime) + lastRandom.map((digit) => ENCODING.charAt(digit)).join('');
  };
}

export const ulid: UlidFactory = createUlidFactory();

export function isUlid(value: string): boolean {
  return ULID_PATTERN.test(value);
}

/** Id of a milestone or a source of `goalId`. */
export function childId(goalId: string, id: string = ulid()): string {
  return `${goalId}-${id}`;
}

/** NFR1.15: true only for `<goalId>-<ULID>`; anything else belongs to another goal. */
export function belongsToGoal(id: string, goalId: string): boolean {
  const prefix = `${goalId}-`;
  return (
    goalId.length > 0 &&
    id.length === prefix.length + ULID_LENGTH &&
    id.startsWith(prefix) &&
    isUlid(id.slice(prefix.length))
  );
}
