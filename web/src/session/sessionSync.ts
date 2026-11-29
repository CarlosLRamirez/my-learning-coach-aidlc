// Save cycle of a study session (reliability-design.md, performance-design.md, security-design.md):
// 1. every change is written at once to the PendingSave of localStorage (Q1), under
//    `mlc.pendingSave.v1.<sessionId>`; if localStorage fails it stays in memory (NFR3.9);
// 2. the first change arms a single 4 s timer that later changes do not restart (NFR5.10); only
//    one send is in flight at a time, with its own Idempotency-Key, the tab and the known revision;
// 3. a network failure or a 5xx is retried with the same key and body (the client waits 1, 2 and
//    4 s); a 409 is handled by its code, with at most 3 silent resends in a row; a 401 keeps
//    everything and resends with the same key after signing in again (BR12.3);
// 4. "Guardado" is only shown after a 200 with nothing changed since that send (NFR8.10).
// Text that could not be saved goes to `mlc.unsaved.v1.<tabId>`, which only "Descartar" removes.
import { ApiError, type ApiClient } from '../api/client';
import type { AutosaveInput, PauseReason, PomodoroPhase, Session } from '../api/types';
import { INITIAL_CLOCK } from './pomodoroClock';

export const SAVE_DELAY_MS = 4000;
/**
 * NFR5.10: timed saves start at least 5 s apart, so typing without pause gives at most 12 a
 * minute. A change right after a save waits for the next slot, which still sends it at most 5 s
 * after the change (BR10.1). Explicit sends (lost focus, Terminar, Reintentar) do not wait.
 */
export const MIN_SEND_INTERVAL_MS = 5000;
/** While offline, how often a send is tried again besides the browser's `online` event. */
export const OFFLINE_RETRY_MS = 5000;
/** REVISION_STALE or CONFLICT answers resent in a row before showing the error (no loops). */
export const MAX_SILENT_RESENDS = 3;

export const PENDING_PREFIX = 'mlc.pendingSave.v1.';
export const UNSAVED_PREFIX = 'mlc.unsaved.v1.';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'offline' | 'error';
export type FlushOutcome = 'saved' | 'offline' | 'unauthorized' | 'taken' | 'gone' | 'error';

/** What a save carries: the notes and the clock (entities.md, PendingSave). */
export interface SaveState {
  notes: string;
  phase: PomodoroPhase;
  cycle: number;
  remainingSeconds: number;
  workSeconds: number;
  paused: boolean;
  pauseReason?: PauseReason;
}

/** The record kept in localStorage (NFR1.18): never tokens nor goal data. */
export interface PendingSave {
  sessionId: string;
  notes: string;
  pomodoroPhase: PomodoroPhase;
  pomodoroCycle: number;
  phaseRemainingSeconds: number;
  workSecondsAccumulated: number;
  paused: boolean;
  pauseReason?: PauseReason;
  tabId: string;
  baseRevision: number;
  clientUpdatedAt: string;
  pendingAction: 'save';
  /** Key of the send in flight, so its retries reuse it (NFR2.16). */
  idempotencyKey?: string;
}

export interface UnsavedEntry {
  id: string;
  text: string;
  /** This tab lost the session or its notes were kept aside, or a previous session's buffer. */
  origin: 'thisTab' | 'previousSession';
  savedAt: string;
}

export interface SyncSnapshot {
  status: SaveStatus;
  /** The code of the last failure, shown next to Reintentar (NFR8.12). */
  errorCode?: string;
  /** localStorage refused the buffer: it only lives in this page (NFR3.9). */
  storageBlocked: boolean;
}

// ---------------------------------------------------------------- storage helpers

function browserStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function readJson<T>(storage: Storage | null, key: string): T | null {
  try {
    const raw = storage?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** Returns false when the browser refused to store (quota, private mode). */
function writeJson(storage: Storage | null, key: string, value: unknown): boolean {
  try {
    if (!storage) return false;
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function removeKey(storage: Storage | null, key: string): void {
  try {
    storage?.removeItem(key);
  } catch {
    // Nothing stored when storage is blocked.
  }
}

function keysWithPrefix(storage: Storage | null, prefix: string): string[] {
  const keys: string[] = [];
  try {
    for (let index = 0; storage && index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key?.startsWith(prefix)) keys.push(key);
    }
  } catch {
    // Blocked storage has no keys.
  }
  return keys;
}

let tabIdOfThisPage: string | null = null;

/** The id of this page load: in memory only, never in sessionStorage (tech-stack-decisions.md). */
export function pageTabId(): string {
  tabIdOfThisPage ??= crypto.randomUUID();
  return tabIdOfThisPage;
}

// ---------------------------------------------------------------- unsaved text

const memoryUnsaved = new Map<string, UnsavedEntry[]>();
const unsavedListeners = new Set<() => void>();

export function readUnsaved(tabId: string, storage = browserStorage()): UnsavedEntry[] {
  return (
    readJson<UnsavedEntry[]>(storage, UNSAVED_PREFIX + tabId) ?? memoryUnsaved.get(tabId) ?? []
  );
}

function writeUnsaved(tabId: string, entries: UnsavedEntry[], storage: Storage | null) {
  if (entries.length === 0) {
    removeKey(storage, UNSAVED_PREFIX + tabId);
    memoryUnsaved.delete(tabId);
  } else if (writeJson(storage, UNSAVED_PREFIX + tabId, entries)) {
    memoryUnsaved.delete(tabId);
  } else {
    memoryUnsaved.set(tabId, entries); // NFR3.9: refused by the browser, kept in this page
  }
  for (const listener of unsavedListeners) listener();
}

export function addUnsaved(
  tabId: string,
  text: string,
  origin: UnsavedEntry['origin'],
  storage = browserStorage(),
): void {
  if (text.trim().length === 0) return;
  const entries = readUnsaved(tabId, storage);
  if (entries.some((existing) => existing.text === text)) return; // already kept aside
  const entry: UnsavedEntry = {
    id: crypto.randomUUID(),
    text,
    origin,
    savedAt: new Date().toISOString(),
  };
  writeUnsaved(tabId, [...entries, entry], storage);
}

/** Only "Descartar" calls this (security-design.md). */
export function removeUnsaved(tabId: string, id: string, storage = browserStorage()): void {
  writeUnsaved(
    tabId,
    readUnsaved(tabId, storage).filter((entry) => entry.id !== id),
    storage,
  );
}

export function subscribeUnsaved(listener: () => void): () => void {
  unsavedListeners.add(listener);
  return () => unsavedListeners.delete(listener);
}

// ---------------------------------------------------------------- buffers of other sessions

export function readPendingSave(sessionId: string, storage = browserStorage()): PendingSave | null {
  const pending = readJson<PendingSave>(storage, PENDING_PREFIX + sessionId);
  return pending?.sessionId === sessionId ? pending : null;
}

/**
 * Opening the app (security-design.md): a PendingSave of a session that is no longer the active
 * one is never sent to another session. Its text becomes unsaved text of this tab and it is
 * removed.
 */
export function reconcileStaleBuffers(
  activeSessionId: string | null,
  tabId: string,
  storage = browserStorage(),
): void {
  for (const key of keysWithPrefix(storage, PENDING_PREFIX)) {
    if (key === PENDING_PREFIX + activeSessionId) continue;
    const pending = readJson<PendingSave>(storage, key);
    if (pending?.notes) addUnsaved(tabId, pending.notes, 'previousSession', storage);
    removeKey(storage, key);
  }
}

export function hasPendingSaves(storage = browserStorage()): boolean {
  return keysWithPrefix(storage, PENDING_PREFIX).length > 0;
}

/** "Salir igual": the buffers are dropped (NFR1.18). */
export function clearPendingSaves(storage = browserStorage()): void {
  for (const key of keysWithPrefix(storage, PENDING_PREFIX)) removeKey(storage, key);
}

// ---------------------------------------------------------------- the sync

export function stateFromSession(session: Session): SaveState {
  return {
    notes: session.notes,
    phase: session.pomodoroPhase ?? INITIAL_CLOCK.phase,
    cycle: session.pomodoroCycle ?? INITIAL_CLOCK.cycle,
    remainingSeconds: session.phaseRemainingSeconds ?? INITIAL_CLOCK.remainingSeconds,
    workSeconds: session.workSecondsAccumulated,
    paused: session.paused ?? false,
    ...(session.pauseReason ? { pauseReason: session.pauseReason } : {}),
  };
}

export function stateFromPending(pending: PendingSave): SaveState {
  return {
    notes: pending.notes,
    phase: pending.pomodoroPhase,
    cycle: pending.pomodoroCycle,
    remainingSeconds: pending.phaseRemainingSeconds,
    workSeconds: pending.workSecondsAccumulated,
    paused: pending.paused,
    ...(pending.pauseReason ? { pauseReason: pending.pauseReason } : {}),
  };
}

export interface SessionSyncOptions {
  api: Pick<ApiClient, 'autosave'>;
  session: Session;
  tabId?: string;
  /** Injectable for tests; localStorage by default (null: no storage at all). */
  storage?: Storage | null;
  newKey?: () => string;
  isOnline?: () => boolean;
  nowIso?: () => string;
  /** The indicator changed. */
  onChange?: (snapshot: SyncSnapshot) => void;
  /** 409 SESSION_TAKEN: another tab owns the session; this one stops its clock (BR10.4). */
  onTaken?: (current: Session | null) => void;
  /** 409 SESSION_NOT_ACTIVE (or 404): the session was closed or discarded elsewhere. */
  onGone?: () => void;
  /** A take-over kept the stored notes: show the server's state (BR10.5). */
  onAdopt?: (session: Session) => void;
}

export interface SessionSync {
  readonly sessionId: string;
  readonly tabId: string;
  /** A change of the notes or the clock: buffered at once and sent within 5 s. */
  update(state: SaveState): void;
  /** Sends what is pending now (the notes lost focus). */
  saveSoon(): void;
  /** Sends everything pending and waits for the server (Completar, Salir). */
  flush(): Promise<FlushOutcome>;
  /** Listens to the browser's online/offline events again (a remounted screen). */
  start(): void;
  /** BR10.5: "Usar aquí", Retomar or opening P3 in another tab. */
  takeOver(state: SaveState): Promise<FlushOutcome>;
  /** Reintentar, back online or signed in again. */
  retry(): void;
  hasUnsent(): boolean;
  /** The buffered state, or null when everything was confirmed. */
  pendingState(): SaveState | null;
  snapshot(): SyncSnapshot;
  /** No more sends while a discard of this tab is in flight. */
  suspend(): void;
  /** The discard failed: sending goes on. */
  unsuspend(): void;
  /** The session ended in this tab: the buffer is removed and the sync stops. */
  release(): void;
  dispose(): void;
}

interface Send {
  key: string;
  body: AutosaveInput;
  version: number;
}

const conflictSession = (error: ApiError): Session | null =>
  (error.body?.session as Session | null | undefined) ?? null;

export function createSessionSync(options: SessionSyncOptions): SessionSync {
  const { api, session } = options;
  const sessionId = session.sessionId;
  const tabId = options.tabId ?? pageTabId();
  const storage = options.storage === undefined ? browserStorage() : options.storage;
  const newKey = options.newKey ?? (() => crypto.randomUUID());
  const isOnline =
    options.isOnline ?? (() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const nowIso = options.nowIso ?? (() => new Date().toISOString());

  let revision = session.revision ?? 0;
  const stored = readPendingSave(sessionId, storage);
  let latest: SaveState | null = stored ? stateFromPending(stored) : null;
  let clientUpdatedAt = stored?.clientUpdatedAt ?? nowIso();
  let version = stored ? 1 : 0;
  let savedVersion = 0;
  let current: Send | null = null;
  let takeOverNext = false;
  let resends = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let due = false;
  /** When the last send started (epoch ms), for MIN_SEND_INTERVAL_MS. */
  let lastSendAt = Number.NEGATIVE_INFINITY;
  let flushing = 0;
  let running: Promise<FlushOutcome> | null = null;
  /** Why this tab no longer sends: another tab took it, or it ended (closed, discarded). */
  let ended: 'taken' | 'gone' | null = null;
  let disposed = false;
  /** A discard or a close of this tab is in flight: no autosave may race it. */
  let suspended = false;
  const isStopped = () => disposed || suspended || ended !== null;
  let snapshot: SyncSnapshot = { status: stored ? 'saving' : 'idle', storageBlocked: false };

  function setSnapshot(next: Partial<SyncSnapshot>) {
    snapshot = { ...snapshot, ...next };
    if (next.status && next.status !== 'error') delete snapshot.errorCode;
    options.onChange?.(snapshot);
  }

  const hasUnsent = () => current !== null || (latest !== null && version > savedVersion);

  function persist() {
    if (!latest) return;
    const record: PendingSave = {
      sessionId,
      notes: latest.notes,
      pomodoroPhase: latest.phase,
      pomodoroCycle: latest.cycle,
      phaseRemainingSeconds: latest.remainingSeconds,
      workSecondsAccumulated: latest.workSeconds,
      paused: latest.paused,
      ...(latest.paused && latest.pauseReason ? { pauseReason: latest.pauseReason } : {}),
      tabId,
      baseRevision: revision,
      clientUpdatedAt,
      pendingAction: 'save',
      ...(current ? { idempotencyKey: current.key } : {}),
    };
    const ok = writeJson(storage, PENDING_PREFIX + sessionId, record);
    if (ok === snapshot.storageBlocked) setSnapshot({ storageBlocked: !ok });
  }

  function buildSend(): Send {
    const state = latest ?? INITIAL_STATE;
    const body: AutosaveInput = {
      notes: state.notes,
      pomodoroPhase: state.phase,
      pomodoroCycle: state.cycle,
      phaseRemainingSeconds: state.remainingSeconds,
      workSecondsAccumulated: state.workSeconds,
      paused: state.paused,
      ...(state.paused && state.pauseReason ? { pauseReason: state.pauseReason } : {}),
      clientUpdatedAt,
      tabId,
      baseRevision: revision,
      ...(takeOverNext ? { takeOver: true } : {}),
    };
    const send = { key: newKey(), body, version };
    current = send;
    persist(); // NFR2.16: the key is stored with the buffer before sending
    return send;
  }

  function clearTimers() {
    if (timer) clearTimeout(timer);
    if (retryTimer) clearTimeout(retryTimer);
    timer = null;
    retryTimer = null;
  }

  function arm() {
    if (timer || isStopped()) return;
    const delay = Math.max(SAVE_DELAY_MS, lastSendAt + MIN_SEND_INTERVAL_MS - Date.now());
    timer = setTimeout(() => {
      timer = null;
      if (running) due = true;
      else void run();
    }, delay);
  }

  function onSaved(result: Session, send: Send) {
    revision = result.revision ?? revision + 1;
    current = null;
    resends = 0;
    if (send.body.takeOver) {
      takeOverNext = false;
      const kept = result.notesKept === true || result.notes !== send.body.notes;
      if (kept) {
        // BR10.5: the stored notes were newer; this tab's text is kept aside to copy.
        addUnsaved(tabId, send.body.notes, 'thisTab', storage);
        latest = latest ? { ...latest, notes: result.notes } : latest;
        options.onAdopt?.(result);
      }
    }
    if (version === send.version) {
      savedVersion = version;
      removeKey(storage, PENDING_PREFIX + sessionId);
    } else {
      persist();
    }
  }

  /** Keeps what this tab could not send as unsaved text (security-design.md). */
  function keepUnsentText(server: Session | null) {
    if (latest && hasUnsent() && latest.notes !== server?.notes) {
      addUnsaved(tabId, latest.notes, 'thisTab', storage);
    }
  }

  function handleConflict(error: ApiError): FlushOutcome | 'resend' {
    const server = conflictSession(error);
    if (error.code === 'REVISION_STALE' || error.code === 'CONFLICT') {
      current = null;
      if (resends < MAX_SILENT_RESENDS) {
        resends += 1;
        revision = server?.revision ?? revision;
        return 'resend';
      }
      setSnapshot({ status: 'error', errorCode: error.code });
      return 'error';
    }
    if (error.code === 'SESSION_TAKEN') {
      ended = 'taken';
      clearTimers();
      keepUnsentText(server);
      current = null;
      setSnapshot({ status: 'idle' });
      options.onTaken?.(server);
      return 'taken';
    }
    return gone(server);
  }

  function gone(server: Session | null): FlushOutcome {
    ended = 'gone';
    clearTimers();
    keepUnsentText(server);
    current = null;
    removeKey(storage, PENDING_PREFIX + sessionId);
    setSnapshot({ status: 'idle' });
    options.onGone?.();
    return 'gone';
  }

  function handleFailure(error: unknown): FlushOutcome | 'resend' {
    if (!(error instanceof ApiError)) {
      console.error('Autosave failed', 'UNKNOWN');
      setSnapshot({ status: 'error', errorCode: 'UNKNOWN' });
      return 'error';
    }
    if (error.status === 0) {
      setSnapshot({ status: 'offline' });
      retryTimer ??= setTimeout(() => {
        retryTimer = null;
        void run();
      }, OFFLINE_RETRY_MS);
      return 'offline';
    }
    // BR12.3: the app asks to sign in again; the same key and body go out afterwards.
    if (error.status === 401) return 'unauthorized';
    if (error.status === 409) return handleConflict(error);
    if (error.status === 404) return gone(null);
    console.error('Autosave failed', error.code);
    if (error.status < 500) current = null; // a 4xx is never resent as it is
    setSnapshot({ status: 'error', errorCode: error.code });
    return 'error';
  }

  async function loop(): Promise<FlushOutcome> {
    let accepted = false;
    for (;;) {
      if (isStopped()) return ended ?? 'gone';
      if (!hasUnsent()) {
        // "Guardado" only after a 200 with nothing changed since (NFR8.10); it also ends the
        // error state, which stays until a later save succeeds (NFR8.12).
        if (accepted || snapshot.status === 'saving' || snapshot.status === 'offline') {
          setSnapshot({ status: 'saved' });
        }
        return 'saved';
      }
      if (!isOnline()) {
        setSnapshot({ status: 'offline' });
        return 'offline';
      }
      const send = current ?? buildSend();
      if (snapshot.status !== 'error') setSnapshot({ status: 'saving' });
      lastSendAt = Date.now();
      try {
        const result = await api.autosave(sessionId, send.body, send.key);
        if (isStopped()) return ended ?? 'gone';
        onSaved(result, send);
        accepted = true;
        if (!hasUnsent()) continue;
        if (flushing > 0 || due) {
          due = false;
          continue;
        }
        setSnapshot({ status: 'saving' });
        arm();
        return 'saved';
      } catch (error) {
        const outcome = handleFailure(error);
        if (outcome !== 'resend') return outcome;
      }
    }
  }

  function run(): Promise<FlushOutcome> {
    running ??= loop().finally(() => {
      running = null;
    });
    return running;
  }

  const onOnline = () => {
    if (hasUnsent()) void run();
  };
  const onOffline = () => {
    if (hasUnsent() && !isStopped()) setSnapshot({ status: 'offline' });
  };
  function start() {
    disposed = false;
    if (typeof window === 'undefined') return;
    // The same function is never added twice, so calling start again is harmless.
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
  }
  start();

  function dispose() {
    disposed = true;
    clearTimers();
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    }
  }

  async function flush(): Promise<FlushOutcome> {
    if (isStopped()) return ended ?? 'gone';
    flushing += 1;
    if (timer) clearTimeout(timer);
    timer = null;
    try {
      let outcome: FlushOutcome;
      do {
        outcome = await run();
      } while (outcome === 'saved' && hasUnsent() && !isStopped());
      return outcome;
    } finally {
      flushing -= 1;
    }
  }

  function record(state: SaveState) {
    latest = { ...state };
    clientUpdatedAt = nowIso();
    version += 1;
    persist();
  }

  return {
    sessionId,
    tabId,

    update(state) {
      if (isStopped()) return;
      record(state);
      if (!isOnline()) {
        setSnapshot({ status: 'offline' });
        return;
      }
      if (snapshot.status !== 'error' && !running) setSnapshot({ status: 'saving' });
      arm();
    },

    saveSoon() {
      if (isStopped() || !hasUnsent()) return;
      if (timer) clearTimeout(timer);
      timer = null;
      if (running) due = true;
      else void run();
    },

    flush,
    start,

    takeOver(state) {
      // Only a tab that lost the session may take it again; an ended session stays ended.
      if (disposed || ended === 'gone') return Promise.resolve<FlushOutcome>('gone');
      ended = null;
      takeOverNext = true;
      current = null;
      resends = 0;
      record(state);
      return flush();
    },

    retry() {
      if (isStopped()) return;
      resends = 0;
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
      void run();
    },

    hasUnsent,
    pendingState: () => (hasUnsent() ? latest : null),
    snapshot: () => snapshot,

    suspend() {
      suspended = true;
      clearTimers();
    },

    unsuspend() {
      suspended = false;
      if (hasUnsent()) arm();
    },

    release() {
      dispose();
      removeKey(storage, PENDING_PREFIX + sessionId);
    },

    dispose,
  };
}

const INITIAL_STATE: SaveState = {
  notes: '',
  phase: INITIAL_CLOCK.phase,
  cycle: INITIAL_CLOCK.cycle,
  remainingSeconds: INITIAL_CLOCK.remainingSeconds,
  workSeconds: 0,
  paused: false,
};
