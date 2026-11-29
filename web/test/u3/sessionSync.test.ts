import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../src/api/client';
import type { AutosaveInput, Session } from '../../src/api/types';
import {
  MAX_SILENT_RESENDS,
  PENDING_PREFIX,
  SAVE_DELAY_MS,
  UNSAVED_PREFIX,
  clearPendingSaves,
  createSessionSync,
  hasPendingSaves,
  readUnsaved,
  reconcileStaleBuffers,
  type PendingSave,
  type SaveState,
  type SessionSyncOptions,
} from '../../src/session/sessionSync';
import { buildSession } from '../helpers';

const TAB = '5f0c8a52-1d3b-4e7a-9c21-7b8e6d4f3a10';

/** A Storage in memory; `failWrites` makes setItem throw like a full or private browser. */
class MemoryStorage implements Storage {
  private readonly items = new Map<string, string>();
  failWrites = false;
  get length() {
    return this.items.size;
  }
  clear() {
    this.items.clear();
  }
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  key(index: number) {
    return [...this.items.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.items.delete(key);
  }
  setItem(key: string, value: string) {
    if (this.failWrites) throw new DOMException('full', 'QuotaExceededError');
    this.items.set(key, value);
  }
}

const state = (notes: string, overrides: Partial<SaveState> = {}): SaveState => ({
  notes,
  phase: 'work',
  cycle: 1,
  remainingSeconds: 1400,
  workSeconds: 100,
  paused: false,
  ...overrides,
});

const conflict = (code: string, session: Partial<Session>) =>
  new ApiError(409, code, 'conflicto', undefined, {
    error: { code },
    session: buildSession(session),
  });

function setup(
  overrides: Partial<SessionSyncOptions> = {},
  session = buildSession({ ownerTabId: TAB }),
) {
  const storage = new MemoryStorage();
  let keyCounter = 0;
  const autosave = vi.fn(async (_id: string, input: AutosaveInput) =>
    buildSession({ notes: input.notes, revision: input.baseRevision + 1, ownerTabId: input.tabId }),
  );
  const onChange = vi.fn();
  const sync = createSessionSync({
    api: { autosave },
    session,
    tabId: TAB,
    storage,
    newKey: () => `key-${++keyCounter}`,
    isOnline: () => true,
    onChange,
    ...overrides,
  });
  const status = () => sync.snapshot().status;
  return { sync, storage, autosave, onChange, status };
}

const pendingOf = (storage: Storage) =>
  JSON.parse(storage.getItem(`${PENDING_PREFIX}s-1`) ?? 'null') as PendingSave | null;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('sessionSync (reliability-design.md)', () => {
  it('buffers each change at once and sends it within 4 s with the tab and the revision (BR10.1)', async () => {
    const { sync, storage, autosave, status } = setup();
    sync.update(state('Ingress'));
    expect(pendingOf(storage)).toMatchObject({ notes: 'Ingress', tabId: TAB, baseRevision: 0 });
    expect(status()).toBe('saving');

    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS - 1);
    expect(autosave).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(autosave).toHaveBeenCalledWith(
      's-1',
      expect.objectContaining({ notes: 'Ingress', tabId: TAB, baseRevision: 0 }),
      'key-1',
    );
    expect(status()).toBe('saved');
    expect(pendingOf(storage)).toBeNull();
  });

  it('60 s of typing produce at most 12 saves, one at a time (NFR5.10)', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const autosave = vi.fn(async (_id: string, input: AutosaveInput) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 300));
      inFlight -= 1;
      return buildSession({ notes: input.notes, revision: input.baseRevision + 1 });
    });
    const { sync } = setup({ api: { autosave } });
    for (let second = 0; second < 60; second += 1) {
      sync.update(state(`letra ${second}`));
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(autosave.mock.calls.length).toBeLessThanOrEqual(12);
    expect(autosave.mock.calls.length).toBeGreaterThanOrEqual(10);
    expect(maxInFlight).toBe(1);
  });

  it('offline: says so at once, sends nothing, and sends when the connection comes back (BR10.2)', async () => {
    let online = false;
    const { sync, autosave, status, storage } = setup({ isOnline: () => online });
    sync.update(state('Sin red'));
    expect(status()).toBe('offline');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(autosave).not.toHaveBeenCalled();
    expect(pendingOf(storage)?.notes).toBe('Sin red');

    online = true;
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(autosave).toHaveBeenCalledTimes(1);
    expect(status()).toBe('saved');
  });

  it('a reload finds the buffer and sends it again as a take-over of the new tab (Q1, BR10.5)', async () => {
    const storage = new MemoryStorage();
    const old: PendingSave = {
      sessionId: 's-1',
      notes: 'Escrito sin conexión',
      pomodoroPhase: 'break',
      pomodoroCycle: 2,
      phaseRemainingSeconds: 200,
      workSecondsAccumulated: 3000,
      paused: false,
      tabId: 'b1b1b1b1-0000-4000-8000-000000000001',
      baseRevision: 4,
      clientUpdatedAt: '2026-11-27T15:00:00.000Z',
      pendingAction: 'save',
      idempotencyKey: 'old-key',
    };
    storage.setItem(`${PENDING_PREFIX}s-1`, JSON.stringify(old));
    const { sync, autosave } = setup({ storage }, buildSession({ revision: 4 }));

    const pending = sync.pendingState();
    expect(pending).toMatchObject({
      notes: 'Escrito sin conexión',
      phase: 'break',
      workSeconds: 3000,
    });
    await sync.takeOver({ ...pending!, paused: true, pauseReason: 'resume' });

    expect(autosave).toHaveBeenCalledWith(
      's-1',
      expect.objectContaining({
        notes: 'Escrito sin conexión',
        tabId: TAB,
        takeOver: true,
        paused: true,
      }),
      'key-1',
    );
    expect(storage.getItem(`${PENDING_PREFIX}s-1`)).toBeNull();
  });

  it('REVISION_STALE and CONFLICT adopt the revision received and resend silently with a new key', async () => {
    const autosave = vi
      .fn()
      .mockRejectedValueOnce(conflict('REVISION_STALE', { revision: 7 }))
      .mockRejectedValueOnce(conflict('CONFLICT', { revision: 8 }))
      .mockResolvedValueOnce(buildSession({ notes: 'n', revision: 9 }));
    const { sync, status, onChange } = setup({ api: { autosave } });
    sync.update(state('n'));
    await sync.flush();

    expect(autosave.mock.calls.map((call) => [call[1].baseRevision, call[2]])).toEqual([
      [0, 'key-1'],
      [7, 'key-2'],
      [8, 'key-3'],
    ]);
    expect(status()).toBe('saved');
    expect(onChange.mock.calls.some(([snapshot]) => snapshot.status === 'error')).toBe(false);
  });

  it(`after ${MAX_SILENT_RESENDS} resends in a row shows the error with its code, never a loop`, async () => {
    const autosave = vi.fn().mockRejectedValue(conflict('REVISION_STALE', { revision: 3 }));
    const { sync } = setup({ api: { autosave } });
    sync.update(state('n'));
    const outcome = await sync.flush();
    expect(outcome).toBe('error');
    expect(autosave).toHaveBeenCalledTimes(MAX_SILENT_RESENDS + 1);
    expect(sync.snapshot()).toMatchObject({ status: 'error', errorCode: 'REVISION_STALE' });
  });

  it('SESSION_TAKEN stops this tab, keeps its text aside and never says "Guardado"; "Usar aquí" takes it back (BR10.4)', async () => {
    const onTaken = vi.fn();
    const autosave = vi
      .fn()
      .mockRejectedValueOnce(
        conflict('SESSION_TAKEN', { ownerTabId: 'other', revision: 5, notes: 'De B' }),
      )
      .mockResolvedValueOnce(buildSession({ notes: 'De A', revision: 6 }));
    const { sync, status, onChange, storage } = setup({ api: { autosave }, onTaken });
    sync.update(state('De A'));
    expect(await sync.flush()).toBe('taken');

    expect(onTaken).toHaveBeenCalledWith(expect.objectContaining({ ownerTabId: 'other' }));
    expect(onChange.mock.calls.some(([snapshot]) => snapshot.status === 'saved')).toBe(false);
    expect(readUnsaved(TAB, storage).map((entry) => entry.text)).toEqual(['De A']);
    sync.update(state('ignorado')); // a stopped tab writes nothing
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(autosave).toHaveBeenCalledTimes(1);

    expect(await sync.takeOver(state('De A', { paused: true, pauseReason: 'resume' }))).toBe(
      'saved',
    );
    expect(autosave.mock.calls[1]?.[1]).toMatchObject({ takeOver: true, baseRevision: 0 });
    expect(status()).toBe('saved');
  });

  it("a take-over whose notes the server kept shows the stored ones and keeps this tab's text to copy (BR10.5)", async () => {
    const onAdopt = vi.fn();
    const autosave = vi.fn(async () =>
      buildSession({ notes: 'De B', revision: 3, notesKept: true }),
    );
    const { sync, storage } = setup({ api: { autosave }, onAdopt }, buildSession({ revision: 1 }));
    await sync.takeOver(state('Vieja de A'));
    expect(onAdopt).toHaveBeenCalledWith(expect.objectContaining({ notes: 'De B' }));
    expect(readUnsaved(TAB, storage)).toEqual([
      expect.objectContaining({ text: 'Vieja de A', origin: 'thisTab' }),
    ]);
  });

  it('SESSION_NOT_ACTIVE keeps the unsent text, removes the buffer and reports the session gone', async () => {
    const onGone = vi.fn();
    const autosave = vi
      .fn()
      .mockRejectedValue(conflict('SESSION_NOT_ACTIVE', { status: 'discarded' }));
    const { sync, storage } = setup({ api: { autosave }, onGone });
    sync.update(state('Lo último'));
    expect(await sync.flush()).toBe('gone');
    expect(onGone).toHaveBeenCalledTimes(1);
    expect(storage.getItem(`${PENDING_PREFIX}s-1`)).toBeNull();
    expect(storage.getItem(`${UNSAVED_PREFIX}${TAB}`)).toContain('Lo último');
  });

  it('a 5xx shows "No se pudo guardar" and Reintentar resends the same key and body (BR10.3, NFR2.16)', async () => {
    const autosave = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(500, 'SERVER', 'No se pudo guardar'))
      .mockResolvedValueOnce(buildSession({ notes: 'n', revision: 1 }));
    const { sync, status, storage } = setup({ api: { autosave } });
    sync.update(state('n'));
    expect(await sync.flush()).toBe('error');
    expect(sync.snapshot()).toMatchObject({ status: 'error', errorCode: 'SERVER' });
    expect(pendingOf(storage)?.idempotencyKey).toBe('key-1');

    sync.retry();
    await vi.advanceTimersByTimeAsync(0);
    expect(autosave.mock.calls[1]?.[2]).toBe('key-1');
    expect(autosave.mock.calls[1]?.[1]).toEqual(autosave.mock.calls[0]?.[1]);
    expect(status()).toBe('saved');
  });

  it('a 401 keeps everything and, once signed in again, resends with the same key (BR12.3)', async () => {
    const autosave = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(401, 'UNAUTHORIZED', 'Tu sesión terminó.'))
      .mockResolvedValueOnce(buildSession({ notes: 'Antes de vencer', revision: 1 }));
    const { sync, storage, status } = setup({ api: { autosave } });
    sync.update(state('Antes de vencer'));
    expect(await sync.flush()).toBe('unauthorized');
    expect(sync.pendingState()?.notes).toBe('Antes de vencer');
    expect(pendingOf(storage)?.notes).toBe('Antes de vencer');

    sync.retry(); // App bumps authEpoch after the new sign-in
    await vi.advanceTimersByTimeAsync(0);
    expect(autosave.mock.calls.map((call) => call[2])).toEqual(['key-1', 'key-1']);
    expect(status()).toBe('saved');
  });

  it('when localStorage refuses the buffer it stays in memory, warns, and still saves; old buffers become unsaved text (NFR3.9, NFR1.18)', async () => {
    const storage = new MemoryStorage();
    storage.failWrites = true;
    const { sync, status } = setup({ storage });
    sync.update(state('x'.repeat(20000)));
    expect(sync.snapshot().storageBlocked).toBe(true);
    expect(sync.pendingState()?.notes).toHaveLength(20000);
    await sync.flush();
    expect(status()).toBe('saved');

    storage.failWrites = false;
    storage.setItem(`${PENDING_PREFIX}old`, JSON.stringify({ sessionId: 'old', notes: 'De ayer' }));
    storage.setItem(`${PENDING_PREFIX}s-2`, JSON.stringify({ sessionId: 's-2', notes: 'Activa' }));
    reconcileStaleBuffers('s-2', TAB, storage);
    expect(readUnsaved(TAB, storage)).toEqual([
      expect.objectContaining({ text: 'De ayer', origin: 'previousSession' }),
    ]);
    expect(hasPendingSaves(storage)).toBe(true);
    clearPendingSaves(storage);
    expect(hasPendingSaves(storage)).toBe(false);
  });
});
