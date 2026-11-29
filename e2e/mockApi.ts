// Stateful mock of the API (contracts C1-C3, with the U2 routes of C2) for Playwright,
// installed with page.route. It follows the same rules as the server: one active goal, the
// last milestone stays, finishing needs every milestone done, switching goals is refused while
// a session is active, and every write is replayed for a repeated Idempotency-Key.
// U3: the session has an owner tab and a revision; the autosave answers 409 SESSION_TAKEN,
// REVISION_STALE or SESSION_NOT_ACTIVE like the server, takes over with `takeOver`, and discard
// exists. Installed on a BrowserContext, two pages share one state (two tabs).
// U4: GET /api/progress (C4) computed with the server's own pure functions over `history` plus the
// sessions closed here, and GET /api/goals/{goalId} for any goal, finished ones included.
import type { BrowserContext, Page, Route } from '@playwright/test';
import type { CompletedSession } from '../api/src/domain/entities';
import { computeDays } from '../api/src/domain/progress/grid';
import { computePlant } from '../api/src/domain/progress/plant';
import type {
  FinishedGoal,
  Goal,
  LastClosingNote,
  Session,
  WaitlistItem,
} from '../web/src/api/types';
import { E2E_ACCESS_TOKEN } from './constants';

export interface ApiCall {
  method: string;
  path: string;
  idempotencyKey?: string;
  body?: Record<string, unknown>;
}

type Interest = Extract<WaitlistItem, { kind: 'interest' }>;

export interface MockState {
  goal: Goal | null;
  active: Session | null;
  lastNote: LastClosingNote | null;
  closedSessions: Session[];
  calls: ApiCall[];
  /** How many upcoming PATCH requests answer 500. */
  failPatches: number;
  /** U3: how many upcoming PATCH requests answer 401 (the user session expired). */
  unauthorizedPatches: number;
  /** U3: discarded sessions. */
  discardedSessions: Session[];
  /** U2: paused goals (with the moment they moved to the waitlist) and finished goals. */
  waiting: (Goal & { waitingSince: string })[];
  finished: (Goal & { finishedAt: string })[];
  interests: Interest[];
  /** U4: sessions completed before the test (C5 items); the ones closed here are added to them. */
  history: CompletedSession[];
  /** U4: how many upcoming GET /api/progress requests answer 500. */
  failProgress: number;
}

/** U4: a completed session closed at 20:00 UTC of `day`. */
export function historyEntry(
  day: string,
  goalMet = true,
  sessionId = `h-${day}`,
): CompletedSession {
  return { sessionId, closedLocalDay: day, goalMet, closedAt: `${day}T20:00:00.000Z` };
}

export function goalFixture(): Goal {
  return {
    goalId: 'g-1',
    name: 'Certificación CKA',
    doneDefinition: 'Aprobar el examen',
    deadline: '2027-03-31',
    status: 'active',
    milestones: ['Lab de Services', 'Lab de Ingress', 'Lab de Storage', 'Simulacro'].map(
      (title, index) => ({ milestoneId: `m-${index + 1}`, title, completed: false }),
    ),
    sources: [],
    progress: { completed: 0, total: 4, percent: 0 },
    readyToStudy: true,
  };
}

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

const error = (route: Route, status: number, code: string, message: string, extra = {}) =>
  json(route, status, { error: { code, message }, ...extra });

type Reply = { status: number; body: unknown } | Promise<void>;

/** Recomputes the derived fields of C2 after a change. */
function refresh(goal: Goal): Goal {
  const total = goal.milestones.length;
  const completed = goal.milestones.filter((m) => m.completed).length;
  return {
    ...goal,
    progress: {
      completed,
      total,
      percent: total === 0 ? 0 : Math.floor((completed * 100) / total),
    },
    readyToStudy: Boolean(goal.doneDefinition) && Boolean(goal.deadline) && total > 0,
  };
}

/** U3: a session as the server stores it since U3 (owner, revision, Pomodoro state). */
export function sessionFixture(overrides: Partial<Session> = {}): Session {
  return {
    sessionId: 's-resume',
    status: 'active',
    todayGoal: 'Lab de Ingress',
    sourceId: null,
    notes: 'Ingress con TLS',
    workSecondsAccumulated: 1878,
    startedAt: '2026-11-27T14:00:00.000Z',
    pomodoroPhase: 'work',
    pomodoroCycle: 2,
    phaseRemainingSeconds: 1122,
    paused: false,
    ownerTabId: '00000000-0000-4000-8000-0000000000aa',
    revision: 3,
    ...overrides,
  };
}

const conflictCodes = {
  SESSION_TAKEN: 'Esta sesión sigue en otra pestaña.',
  REVISION_STALE: 'La sesión tiene un guardado más reciente.',
  SESSION_NOT_ACTIVE: 'La sesión ya no está activa.',
} as const;

export async function mockApi(
  target: Page | BrowserContext,
  initial: Partial<MockState> = {},
): Promise<MockState> {
  const state: MockState = {
    goal: null,
    active: null,
    lastNote: null,
    closedSessions: [],
    calls: [],
    failPatches: 0,
    unauthorizedPatches: 0,
    discardedSessions: [],
    waiting: [],
    finished: [],
    interests: [],
    history: [],
    failProgress: 0,
    ...initial,
  };
  const replies = new Map<string, { status: number; body: unknown }>();
  let sessionCounter = 0;
  let idCounter = 0;
  const nextId = (prefix: string) => `${prefix}-u2-${++idCounter}`;
  const now = () => new Date().toISOString();

  /** Moves the active goal to the waitlist (BR6.4, BR6.5). */
  function pauseActiveGoal() {
    if (state.goal) state.waiting.push({ ...state.goal, status: 'waiting', waitingSince: now() });
    state.goal = null;
  }

  function switchRefused(route: Route, confirmReplace: unknown): Reply | null {
    if (state.goal && confirmReplace !== true) {
      return error(route, 409, 'ACTIVE_GOAL_EXISTS', 'Ya tienes una meta activa');
    }
    if (state.goal && state.active) {
      return error(
        route,
        409,
        'ACTIVE_SESSION',
        'Termina o descarta la sesión activa antes de cambiar de meta.',
      );
    }
    return null;
  }

  function handleGoalWrite(
    route: Route,
    method: string,
    path: string,
    body: Record<string, unknown>,
  ): Reply | null {
    const goalMatch = /^\/api\/goals\/([^/]+)(\/.*)?$/.exec(path);
    if (!goalMatch) return null;
    const [, goalId, rest = ''] = goalMatch;
    if (method === 'POST' && rest === '/activate') {
      const target = state.waiting.find((goal) => goal.goalId === goalId);
      if (!target)
        return error(route, 409, 'GOAL_NOT_EDITABLE', 'Esa meta no está en la lista de espera.');
      const refused = switchRefused(route, body.confirmReplace);
      if (refused) return refused;
      pauseActiveGoal();
      state.waiting = state.waiting.filter((goal) => goal.goalId !== goalId);
      const { waitingSince: _paused, ...goal } = target;
      state.goal = { ...goal, status: 'active' };
      return { status: 200, body: state.goal };
    }
    if (!state.goal || state.goal.goalId !== goalId) {
      return error(route, 409, 'GOAL_NOT_EDITABLE', 'Solo puedes cambiar la meta activa.');
    }
    const goal = state.goal;
    const milestone = /^\/milestones\/([^/]+)$/.exec(rest);
    const source = /^\/sources\/([^/]+)$/.exec(rest);
    if (method === 'PATCH' && rest === '') {
      state.goal = refresh({ ...goal, ...body });
    } else if (method === 'POST' && rest === '/milestones') {
      const added = { milestoneId: nextId('m'), title: String(body.title), completed: false };
      state.goal = refresh({ ...goal, milestones: [...goal.milestones, added] });
      return { status: 201, body: state.goal };
    } else if (method === 'PATCH' && milestone) {
      state.goal = refresh({
        ...goal,
        milestones: goal.milestones.map((m) =>
          m.milestoneId === milestone[1]
            ? {
                ...m,
                title: String(body.title ?? m.title),
                completed: Boolean(body.completed ?? m.completed),
              }
            : m,
        ),
      });
    } else if (method === 'DELETE' && milestone) {
      if (goal.milestones.length <= 1) {
        return error(route, 409, 'LAST_MILESTONE', 'La meta necesita al menos un hito');
      }
      state.goal = refresh({
        ...goal,
        milestones: goal.milestones.filter((m) => m.milestoneId !== milestone[1]),
      });
    } else if (method === 'POST' && rest === '/sources') {
      const added = { sourceId: nextId('s'), name: String(body.name) };
      state.goal = { ...goal, sources: [...goal.sources, added] };
      return { status: 201, body: state.goal };
    } else if (method === 'DELETE' && source) {
      state.goal = { ...goal, sources: goal.sources.filter((s) => s.sourceId !== source[1]) };
    } else if (method === 'POST' && rest === '/finish') {
      if (goal.milestones.length === 0 || goal.milestones.some((m) => !m.completed)) {
        return error(route, 409, 'MILESTONES_PENDING', 'Aún quedan hitos pendientes.');
      }
      if (state.active) {
        return error(
          route,
          409,
          'ACTIVE_SESSION',
          'Termina o descarta la sesión activa antes de terminar la meta.',
        );
      }
      const finished = { ...goal, status: 'finished' as const, finishedAt: now() };
      state.finished.unshift(finished);
      state.goal = null;
      return { status: 200, body: finished };
    } else {
      return error(route, 404, 'ROUTE_NOT_FOUND', 'No existe esa ruta.');
    }
    return { status: 200, body: state.goal };
  }

  function handleWaitlistWrite(
    route: Route,
    method: string,
    path: string,
    body: Record<string, unknown>,
  ): Reply | null {
    if (method === 'POST' && path === '/api/waitlist') {
      const title = String(body.title ?? '').trim();
      if (!title)
        return error(route, 400, 'VALIDATION_FAILED', 'Escribe el interés antes de agregarlo.');
      const added: Interest = {
        kind: 'interest',
        interestId: nextId('i'),
        title,
        createdAt: now(),
      };
      state.interests.push(added);
      return { status: 201, body: added };
    }
    const match = /^\/api\/waitlist\/([^/]+)(\/activate)?$/.exec(path);
    if (!match) return null;
    const interest = state.interests.find((item) => item.interestId === match[1]);
    if (!interest) return error(route, 404, 'INTEREST_NOT_FOUND', 'No encontré ese interés.');
    if (method === 'DELETE' && !match[2]) {
      state.interests = state.interests.filter((item) => item !== interest);
      return { status: 200, body: { interestId: interest.interestId } };
    }
    if (method === 'POST' && match[2]) {
      const refused = switchRefused(route, body.confirmReplace);
      if (refused) return refused;
      pauseActiveGoal();
      state.interests = state.interests.filter((item) => item !== interest);
      state.goal = refresh({
        goalId: nextId('g'),
        name: interest.title,
        doneDefinition: null,
        deadline: null,
        status: 'active',
        milestones: [],
        sources: [],
        progress: { completed: 0, total: 0, percent: 0 },
        readyToStudy: false,
      });
      return { status: 201, body: state.goal };
    }
    return null;
  }

  /** U3: the PATCH algorithm of reliability-design.md, as the server runs it. */
  function autosave(route: Route, sessionId: string, body: Record<string, unknown>): Reply {
    const current = state.active;
    if (!current || current.sessionId !== sessionId) {
      return error(route, 409, 'SESSION_NOT_ACTIVE', conflictCodes.SESSION_NOT_ACTIVE, {
        session: null,
      });
    }
    if (state.failPatches > 0) {
      state.failPatches -= 1;
      return error(route, 500, 'INTERNAL', 'Algo falló en el servidor. Intenta de nuevo.');
    }
    const revision = current.revision ?? 0;
    const takeOver = body.takeOver === true;
    const rejection = !takeOver
      ? current.ownerTabId !== body.tabId
        ? 'SESSION_TAKEN'
        : revision !== body.baseRevision
          ? 'REVISION_STALE'
          : null
      : null;
    if (rejection) {
      return error(route, 409, rejection, conflictCodes[rejection], { session: current });
    }
    const stale = takeOver && Number(body.baseRevision) < revision;
    const notesKept = stale && body.notes !== undefined && body.notes !== current.notes;
    const applies = !stale;
    state.active = {
      ...current,
      ...(applies
        ? {
            notes: String(body.notes ?? current.notes),
            pomodoroPhase: body.pomodoroPhase as Session['pomodoroPhase'],
            pomodoroCycle: Number(body.pomodoroCycle),
            phaseRemainingSeconds: Number(body.phaseRemainingSeconds),
            paused: Boolean(body.paused),
            ...(body.pauseReason
              ? { pauseReason: body.pauseReason as Session['pauseReason'] }
              : {}),
          }
        : {}),
      workSecondsAccumulated: Math.max(
        current.workSecondsAccumulated,
        Number(body.workSecondsAccumulated ?? 0),
      ),
      revision: revision + 1,
      ...(takeOver ? { ownerTabId: String(body.tabId) } : {}),
    };
    return { status: 200, body: takeOver ? { ...state.active, notesKept } : state.active };
  }

  async function handleWrite(
    route: Route,
    method: string,
    path: string,
    body: Record<string, unknown>,
  ): Promise<Reply> {
    if (method === 'POST' && path === '/api/goals') {
      const refused = switchRefused(route, body.confirmReplace);
      if (refused) return refused;
      pauseActiveGoal();
      const milestones = (body.milestones as string[]).map((title, index) => ({
        milestoneId: `m-${index + 1}`,
        title,
        completed: false,
      }));
      state.goal = refresh({
        ...goalFixture(),
        goalId: state.waiting.length + state.finished.length > 0 ? nextId('g') : 'g-1',
        name: String(body.name),
        doneDefinition: String(body.doneDefinition),
        deadline: String(body.deadline),
        milestones,
      });
      return { status: 201, body: state.goal };
    }
    if (method === 'POST' && path === '/api/sessions') {
      if (state.active) {
        return error(route, 409, 'SESSION_ALREADY_ACTIVE', 'Ya tienes una sesión activa.', {
          session: state.active,
        });
      }
      if (state.goal && !state.goal.readyToStudy) {
        return error(
          route,
          409,
          'GOAL_NOT_READY',
          'Completa la fecha y al menos un hito para empezar',
        );
      }
      const sourceId = (body.sourceId as string | null | undefined) ?? null;
      const sourceName = state.goal?.sources.find((source) => source.sourceId === sourceId)?.name;
      state.active = {
        sessionId: `s-${++sessionCounter}`,
        status: 'active',
        todayGoal: String(body.todayGoal),
        sourceId,
        notes: '',
        workSecondsAccumulated: 0,
        startedAt: new Date().toISOString(),
        // U3 (NFR2.15): owned by the tab that started it, revision 0, work 1 of 4 at 25:00.
        pomodoroPhase: 'work',
        pomodoroCycle: 1,
        phaseRemainingSeconds: 1500,
        paused: false,
        revision: 0,
        ...(typeof body.tabId === 'string' ? { ownerTabId: body.tabId } : {}),
        ...(sourceName ? { sourceName } : {}),
      };
      return { status: 201, body: state.active };
    }
    const patch = /^\/api\/sessions\/([^/]+)$/.exec(path);
    if (method === 'PATCH' && patch) return autosave(route, patch[1] ?? '', body);
    const discard = /^\/api\/sessions\/([^/]+)\/discard$/.exec(path);
    if (method === 'POST' && discard) {
      if (state.active?.sessionId !== discard[1]) {
        return error(route, 409, 'SESSION_NOT_ACTIVE', conflictCodes.SESSION_NOT_ACTIVE);
      }
      const discarded = { ...state.active, status: 'discarded' as const, discardedAt: now() };
      state.discardedSessions.push(discarded);
      state.active = null;
      return { status: 200, body: discarded };
    }
    const close = /^\/api\/sessions\/([^/]+)\/close$/.exec(path);
    if (method === 'POST' && close) {
      const done = state.closedSessions.find((session) => session.sessionId === close[1]);
      if (done) return { status: 200, body: done };
      if (state.active?.sessionId !== close[1])
        return error(route, 404, 'SESSION_NOT_FOUND', 'No encontré esa sesión.');
      const marked = (body.completedMilestoneIds as string[] | undefined) ?? [];
      if (state.goal && marked.length > 0) {
        state.goal = refresh({
          ...state.goal,
          milestones: state.goal.milestones.map((m) =>
            marked.includes(m.milestoneId) ? { ...m, completed: true } : m,
          ),
        });
      }
      const closed: Session = {
        ...state.active,
        status: 'completed',
        closingNote: String(body.closingNote),
        goalMet: Boolean(body.goalMet),
        closedLocalDay: String(body.closedLocalDay),
        closedAt: new Date().toISOString(),
      };
      state.closedSessions.push(closed);
      state.active = null;
      state.lastNote = { closingNote: closed.closingNote!, closedAt: closed.closedAt! };
      return { status: 200, body: closed };
    }
    return (
      handleGoalWrite(route, method, path, body) ??
      handleWaitlistWrite(route, method, path, body) ??
      error(route, 404, 'ROUTE_NOT_FOUND', 'No existe esa ruta.')
    );
  }

  function handleRead(route: Route, url: URL) {
    if (url.pathname === '/api/goals/active') {
      return state.goal
        ? json(route, 200, state.goal)
        : error(route, 404, 'NO_ACTIVE_GOAL', 'Aún no tienes una meta macro.');
    }
    if (url.pathname === '/api/progress') {
      const today = url.searchParams.get('today') ?? '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) {
        return error(route, 400, 'VALIDATION_FAILED', 'Revisa los datos marcados.');
      }
      if (state.failProgress > 0) {
        state.failProgress -= 1;
        return error(route, 500, 'INTERNAL', 'Algo falló en el servidor. Intenta de nuevo.');
      }
      const completed: CompletedSession[] = [
        ...state.history,
        ...state.closedSessions.map((session) => ({
          sessionId: session.sessionId,
          closedLocalDay: session.closedLocalDay ?? today,
          goalMet: session.goalMet === true,
          closedAt: session.closedAt ?? new Date().toISOString(),
        })),
      ];
      return json(route, 200, {
        plant: computePlant(completed, today),
        days: computeDays(completed, today),
      });
    }
    const goalById = /^\/api\/goals\/([^/]+)$/.exec(url.pathname);
    if (goalById) {
      const goal = [state.goal, ...state.waiting, ...state.finished].find(
        (candidate) => candidate?.goalId === goalById[1],
      );
      return goal
        ? json(route, 200, goal)
        : error(route, 404, 'GOAL_NOT_FOUND', 'No encontré esa meta.');
    }
    if (url.pathname === '/api/sessions/last-closing-note') {
      return state.lastNote
        ? json(route, 200, state.lastNote)
        : error(route, 404, 'NO_CLOSED_SESSIONS', 'Todavía no hay sesiones.');
    }
    if (url.pathname === '/api/sessions/active') {
      return state.active
        ? json(route, 200, state.active)
        : error(route, 404, 'NO_ACTIVE_SESSION', 'No hay una sesión activa.');
    }
    if (url.pathname === '/api/goals' && url.searchParams.get('status') === 'finished') {
      const goals: FinishedGoal[] = state.finished.map(({ goalId, name, finishedAt }) => ({
        goalId,
        name,
        finishedAt,
      }));
      return json(route, 200, { goals });
    }
    if (url.pathname === '/api/waitlist') {
      const paused: WaitlistItem[] = state.waiting.map(
        ({ goalId, name, waitingSince, progress }) => ({
          kind: 'goal',
          goalId,
          name,
          waitingSince,
          progress,
        }),
      );
      const items = [...paused, ...state.interests].sort((a, b) =>
        (a.kind === 'goal' ? a.waitingSince : a.createdAt).localeCompare(
          b.kind === 'goal' ? b.waitingSince : b.createdAt,
        ),
      );
      return json(route, 200, { items });
    }
    return error(route, 404, 'ROUTE_NOT_FOUND', 'No existe esa ruta.');
  }

  await target.route('**/api/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const headers = request.headers();
    const body = (request.postDataJSON() ?? undefined) as Record<string, unknown> | undefined;
    const idempotencyKey = headers['idempotency-key'];
    state.calls.push({ method, path: url.pathname, idempotencyKey, body });

    if (headers.authorization !== `Bearer ${E2E_ACCESS_TOKEN}`) {
      return json(route, 401, { message: 'Unauthorized' });
    }
    // U3 (BR12.3): the user session expires exactly when an autosave goes out.
    if (method === 'PATCH' && state.unauthorizedPatches > 0) {
      state.unauthorizedPatches -= 1;
      return json(route, 401, { message: 'Unauthorized' });
    }
    if (method === 'GET') return handleRead(route, url);
    if (!idempotencyKey) return error(route, 400, 'VALIDATION_FAILED', 'Falta Idempotency-Key');
    const replay = replies.get(idempotencyKey);
    if (replay) return json(route, replay.status, replay.body);
    const reply = await handleWrite(route, method, url.pathname, body ?? {});
    if (reply && !(reply instanceof Promise)) {
      replies.set(idempotencyKey, reply);
      return json(route, reply.status, reply.body);
    }
    return undefined;
  });
  return state;
}
