// One JSON line per request (NFR8.1). Only a closed list of fields is accepted (NFR1.12):
// anything else (notes, goals, tokens, headers, bodies) is dropped before writing.
// U4 (NFR8.13, monitoring-design.md): two numeric fields join the list, never dates or texts:
// `sessionsRead` of `progress.get` and `recordsWritten` of the one-off `progress.backfill`.

export const ALLOWED_LOG_FIELDS = [
  'requestId',
  'operation',
  'status',
  'errorCode',
  'durationMs',
  'sessionsRead',
  'recordsWritten',
] as const;

/** U4: the fields that only accept a number. */
const NUMERIC_ONLY_FIELDS: ReadonlySet<string> = new Set(['sessionsRead', 'recordsWritten']);

export type LogField = (typeof ALLOWED_LOG_FIELDS)[number];
export type LogEntry = Partial<Record<LogField, string | number>>;

export interface RequestLogger {
  /** One request line; U4 also writes the `progress.backfill` line through it. */
  request(entry: Record<string, unknown>): void;
}

export function sanitizeLogEntry(entry: Record<string, unknown>): LogEntry {
  const clean: LogEntry = {};
  for (const field of ALLOWED_LOG_FIELDS) {
    const value = entry[field];
    if (typeof value === 'string' && NUMERIC_ONLY_FIELDS.has(field)) continue;
    if (typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))) {
      clean[field] = value;
    }
  }
  return clean;
}

/**
 * U3: the line goes to stdout as it is. console.log would get Lambda's Text prefix (time,
 * request id, level) and then the log event is no longer JSON, which Logs Insights needs to
 * discover fields such as `durationMs` (queries in infra/README.md).
 */
export const writeRawLine = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

export function createLogger(write: (line: string) => void = writeRawLine): RequestLogger {
  return {
    request(entry) {
      write(JSON.stringify(sanitizeLogEntry(entry)));
    },
  };
}
