// HTTP client of the browser (contract rules, NFR5.5, NFR8.2):
// - every request is cut at 10 s;
// - 5xx and network failures are retried 3 times after 1 s, 2 s and 4 s plus a little jitter;
// - 4xx (including 429) are never retried;
// - every write carries an Idempotency-Key that is reused by its own retries;
// - a 401 sends the app back to P0 without losing what is on screen.
// U3 (NFR2.16): one key per logical action. The autosave receives its key from sessionSync;
// closing and discarding a session keep their key per session until the server answers, so a
// retry after signing in again reuses it.
import type {
  AutosaveInput,
  CloseSessionInput,
  CreateGoalInput,
  FinishedGoal,
  Goal,
  LastClosingNote,
  ProgressView,
  SaveNotesInput,
  Session,
  UpdateGoalInput,
  UpdateMilestoneInput,
  WaitlistItem,
} from './types';

export const REQUEST_TIMEOUT_MS = 10_000;
export const RETRY_DELAYS_MS = [1000, 2000, 4000] as const;
export const MAX_JITTER_MS = 250;
export const SAVE_FAILED_MESSAGE = 'No se pudo guardar';
export const LOAD_FAILED_MESSAGE = 'No pude cargar tus datos.';

export class ApiError extends Error {
  override readonly name = 'ApiError';
  constructor(
    /** HTTP status, or 0 when the server could not be reached. */
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
    readonly body?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export interface ApiClientOptions {
  getAccessToken(): Promise<string | null>;
  onUnauthorized(): void;
  fetchFn?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  newKey?: () => string;
  timeoutMs?: number;
  /** U3 (NFR2.15): the tab of this page load, sent when starting a session. */
  tabId?: string;
}

export interface RequestOptions {
  /** U3: the Idempotency-Key of this write, instead of a new one. */
  idempotencyKey?: string;
}

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

interface ErrorPayload {
  error?: { code?: string; message?: string; fields?: Record<string, string> };
}

const isWrite = (method: Method) => method !== 'GET';

async function readJson(response: Response): Promise<Record<string, unknown> | null> {
  try {
    return (await response.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function createApiClient(options: ApiClientOptions) {
  const fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
  const sleep = options.sleep ?? ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const random = options.random ?? Math.random;
  const newKey = options.newKey ?? (() => crypto.randomUUID());
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;

  async function attempt(
    method: Method,
    path: string,
    headers: Record<string, string>,
    body?: string,
  ) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetchFn(path, { method, headers, body, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  async function failFromResponse(response: Response): Promise<never> {
    const payload = ((await readJson(response)) ?? {}) as ErrorPayload & Record<string, unknown>;
    if (response.status === 401) options.onUnauthorized();
    throw new ApiError(
      response.status,
      payload.error?.code ?? `HTTP_${response.status}`,
      payload.error?.message ?? 'La petición no se pudo completar.',
      payload.error?.fields,
      payload,
    );
  }

  async function request<T>(
    method: Method,
    path: string,
    body?: unknown,
    requestOptions: RequestOptions = {},
  ): Promise<T> {
    const token = await options.getAccessToken();
    if (!token) {
      options.onUnauthorized();
      throw new ApiError(401, 'UNAUTHORIZED', 'Tu sesión terminó. Entra de nuevo.');
    }
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    };
    if (isWrite(method)) {
      headers['Content-Type'] = 'application/json';
      headers['Idempotency-Key'] = requestOptions.idempotencyKey ?? newKey();
    }
    const payload = body === undefined ? undefined : JSON.stringify(body);
    let lastStatus = 0;
    for (let index = 0; index <= RETRY_DELAYS_MS.length; index += 1) {
      if (index > 0) await sleep((RETRY_DELAYS_MS[index - 1] ?? 0) + random() * MAX_JITTER_MS);
      let response: Response;
      try {
        response = await attempt(method, path, headers, payload);
      } catch {
        lastStatus = 0; // network failure or timeout: retried
        continue;
      }
      if (response.ok) return (await readJson(response)) as T;
      if (response.status < 500) await failFromResponse(response);
      lastStatus = response.status;
    }
    throw new ApiError(
      lastStatus,
      lastStatus === 0 ? 'NETWORK' : 'SERVER',
      isWrite(method) ? SAVE_FAILED_MESSAGE : LOAD_FAILED_MESSAGE,
    );
  }

  async function orNullOn404<T>(promise: Promise<T>): Promise<T | null> {
    try {
      return await promise;
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  }

  /** NFR2.16: the key of a one-off action on a session, kept until the server answers it. */
  const actionKeys = new Map<string, string>();
  async function sessionAction<T>(action: 'close' | 'discard', sessionId: string, body: unknown) {
    const id = `${action}:${sessionId}`;
    const idempotencyKey = actionKeys.get(id) ?? newKey();
    actionKeys.set(id, idempotencyKey);
    try {
      const result = await request<T>(
        'POST',
        `/api/sessions/${encodeURIComponent(sessionId)}/${action}`,
        body,
        { idempotencyKey },
      );
      actionKeys.delete(id);
      return result;
    } catch (error) {
      // A server answer other than 401 ends the action; a 401 or no answer keeps the key.
      if (error instanceof ApiError && error.status !== 0 && error.status !== 401) {
        actionKeys.delete(id);
      }
      throw error;
    }
  }

  return {
    request,
    getActiveGoal: () => orNullOn404(request<Goal>('GET', '/api/goals/active')),
    createGoal: (input: CreateGoalInput) => request<Goal>('POST', '/api/goals', input),
    getActiveSession: () => orNullOn404(request<Session>('GET', '/api/sessions/active')),
    getLastClosingNote: () =>
      orNullOn404(request<LastClosingNote>('GET', '/api/sessions/last-closing-note')),
    /** Starts a session; when one is already active (409, BR3.3) returns that one instead. */
    async startSession(todayGoal: string, sourceId: string | null = null): Promise<Session> {
      const body = options.tabId
        ? { todayGoal, sourceId, tabId: options.tabId }
        : { todayGoal, sourceId };
      try {
        return await request<Session>('POST', '/api/sessions', body);
      } catch (error) {
        const existing = error instanceof ApiError ? error.body?.session : undefined;
        if (error instanceof ApiError && error.status === 409 && existing)
          return existing as Session;
        throw error;
      }
    },
    saveNotes: (sessionId: string, input: SaveNotesInput) =>
      request<Session>('PATCH', `/api/sessions/${encodeURIComponent(sessionId)}`, input),
    closeSession: (sessionId: string, input: CloseSessionInput) =>
      sessionAction<Session>('close', sessionId, input),
    /** U3 (BR10.1): one autosave, with the key that sessionSync keeps for its retries. */
    autosave: (sessionId: string, input: AutosaveInput, idempotencyKey: string) =>
      request<Session>('PATCH', `/api/sessions/${encodeURIComponent(sessionId)}`, input, {
        idempotencyKey,
      }),
    /** U3 (BR12.2): discards the active session; no body. */
    discardSession: (sessionId: string) => sessionAction<Session>('discard', sessionId, undefined),

    // ---- U2 (C2): goals, milestones, sources and the waitlist. ----
    updateGoal: (goalId: string, input: UpdateGoalInput) =>
      request<Goal>('PATCH', goalPath(goalId), input),
    addMilestone: (goalId: string, title: string) =>
      request<Goal>('POST', `${goalPath(goalId)}/milestones`, { title }),
    updateMilestone: (goalId: string, milestoneId: string, input: UpdateMilestoneInput) =>
      request<Goal>(
        'PATCH',
        `${goalPath(goalId)}/milestones/${encodeURIComponent(milestoneId)}`,
        input,
      ),
    removeMilestone: (goalId: string, milestoneId: string) =>
      request<Goal>('DELETE', `${goalPath(goalId)}/milestones/${encodeURIComponent(milestoneId)}`),
    addSource: (goalId: string, name: string) =>
      request<Goal>('POST', `${goalPath(goalId)}/sources`, { name }),
    removeSource: (goalId: string, sourceId: string) =>
      request<Goal>('DELETE', `${goalPath(goalId)}/sources/${encodeURIComponent(sourceId)}`),
    finishGoal: (goalId: string) => request<Goal>('POST', `${goalPath(goalId)}/finish`, {}),
    activateGoal: (goalId: string, confirmReplace: boolean) =>
      request<Goal>('POST', `${goalPath(goalId)}/activate`, { confirmReplace }),
    async listFinishedGoals(): Promise<FinishedGoal[]> {
      const body = await request<{ goals: FinishedGoal[] }>('GET', '/api/goals?status=finished');
      return body.goals;
    },
    async getWaitlist(): Promise<WaitlistItem[]> {
      return (await request<{ items: WaitlistItem[] }>('GET', '/api/waitlist')).items;
    },
    addInterest: (title: string) => request<WaitlistItem>('POST', '/api/waitlist', { title }),
    removeInterest: (interestId: string) =>
      request<{ interestId: string }>('DELETE', `/api/waitlist/${encodeURIComponent(interestId)}`),
    activateInterest: (interestId: string, confirmReplace: boolean) =>
      request<Goal>('POST', `/api/waitlist/${encodeURIComponent(interestId)}/activate`, {
        confirmReplace,
      }),

    // ---- U4: the plant and the grid (C4), and any goal by id, read-only (C2, BR15.3). ----
    /** `today` is the local day of this computer, `YYYY-MM-DD`. */
    getProgress: (today: string) =>
      request<ProgressView>('GET', `/api/progress?today=${encodeURIComponent(today)}`),
    getGoal: (goalId: string) => request<Goal>('GET', goalPath(goalId)),
  };
}

function goalPath(goalId: string): string {
  return `/api/goals/${encodeURIComponent(goalId)}`;
}

export type ApiClient = ReturnType<typeof createApiClient>;
