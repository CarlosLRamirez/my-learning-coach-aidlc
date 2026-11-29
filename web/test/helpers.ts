// Shared builders for web tests, typed with the contract shapes of web/src/api/types.ts.
import { vi } from 'vitest';
import type { ApiClient } from '../src/api/client';
import type { Goal, PlantState, ProgressView, Session } from '../src/api/types';

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

export function buildGoal(overrides: Partial<Goal> = {}): Goal {
  return {
    goalId: 'g-1',
    name: 'Certificación CKA',
    doneDefinition: 'Aprobar el examen',
    deadline: '2027-03-31',
    status: 'active',
    milestones: [
      { milestoneId: 'm-1', title: 'Lab de Services', completed: false },
      { milestoneId: 'm-2', title: 'Lab de Ingress', completed: false },
      { milestoneId: 'm-3', title: 'Lab de Storage', completed: false },
      { milestoneId: 'm-4', title: 'Simulacro', completed: false },
    ],
    sources: [],
    progress: { completed: 0, total: 4, percent: 0 },
    readyToStudy: true,
    ...overrides,
  };
}

export function buildSession(overrides: Partial<Session> = {}): Session {
  return {
    sessionId: 's-1',
    status: 'active',
    todayGoal: 'Terminar el lab de Ingress',
    sourceId: null,
    notes: '',
    workSecondsAccumulated: 0,
    startedAt: '2026-11-27T15:00:00.000Z',
    ...overrides,
  };
}

/** An ApiClient whose every operation is a mock; tests override what they use. */
export function fakeApi(overrides: Partial<ApiClient> = {}): ApiClient {
  return {
    request: vi.fn(),
    getActiveGoal: vi.fn(async () => buildGoal()),
    createGoal: vi.fn(async () => buildGoal()),
    getActiveSession: vi.fn(async () => null),
    getLastClosingNote: vi.fn(async () => null),
    startSession: vi.fn(async () => buildSession()),
    saveNotes: vi.fn(async (_id: string, input) => buildSession({ notes: input.notes })),
    closeSession: vi.fn(async () => buildSession({ status: 'completed' })),
    // U3: the autosave answers the saved state one revision later; discard answers it discarded.
    autosave: vi.fn(async (_id: string, input) =>
      buildSession({ notes: input.notes, revision: input.baseRevision + 1 }),
    ),
    discardSession: vi.fn(async () => buildSession({ status: 'discarded' })),
    // U2 operations: by default they answer the goal unchanged and empty lists.
    updateGoal: vi.fn(async () => buildGoal()),
    addMilestone: vi.fn(async () => buildGoal()),
    updateMilestone: vi.fn(async () => buildGoal()),
    removeMilestone: vi.fn(async () => buildGoal()),
    addSource: vi.fn(async () => buildGoal()),
    removeSource: vi.fn(async () => buildGoal()),
    finishGoal: vi.fn(async () => buildGoal({ status: 'finished' })),
    activateGoal: vi.fn(async () => buildGoal()),
    listFinishedGoals: vi.fn(async () => []),
    getWaitlist: vi.fn(async () => []),
    addInterest: vi.fn(async (title: string) => ({
      kind: 'interest' as const,
      interestId: '01J00000000000000000000001',
      title,
      createdAt: '2026-11-27T15:00:00.000Z',
    })),
    removeInterest: vi.fn(async (interestId: string) => ({ interestId })),
    activateInterest: vi.fn(async () => buildGoal()),
    // U4: a brote alive and an empty grid by default; any goal by id answers the base goal.
    getProgress: vi.fn(async (today: string) => buildProgress({ today })),
    getGoal: vi.fn(async () => buildGoal()),
    ...overrides,
  } as ApiClient;
}

/**
 * U4: a C4 answer. The 21 days are the three Monday-to-Sunday weeks around `today`; `studied`
 * lists the studied dates.
 */
export function buildProgress({
  today = '2026-11-27',
  plant = {},
  studied = [],
}: {
  today?: string;
  plant?: Partial<PlantState>;
  studied?: string[];
} = {}): ProgressView {
  const [year, month, day] = today.split('-').map(Number) as [number, number, number];
  const todayMs = Date.UTC(year, month - 1, day);
  const weekday = (new Date(todayMs).getUTCDay() + 6) % 7;
  const first = todayMs - (weekday + 14) * 86_400_000;
  const days = Array.from({ length: 21 }, (_, index) => {
    const date = new Date(first + index * 86_400_000).toISOString().slice(0, 10);
    const isFuture = date > today;
    return {
      date,
      studied: !isFuture && studied.includes(date),
      isToday: date === today,
      isFuture,
    };
  });
  return {
    plant: { level: 2, levelName: 'brote', state: 'alive', ...plant },
    days,
  };
}

/** A goal with `total` milestones of which the first `completed` are done. */
export function buildGoalWithProgress(
  total: number,
  completed: number,
  overrides: Partial<Goal> = {},
) {
  const milestones = Array.from({ length: total }, (_, index) => ({
    milestoneId: `g-1-m${index + 1}`,
    title: `Hito ${index + 1}`,
    completed: index < completed,
  }));
  return buildGoal({
    milestones,
    progress: {
      completed,
      total,
      percent: total === 0 ? 0 : Math.floor((completed * 100) / total),
    },
    ...overrides,
  });
}
