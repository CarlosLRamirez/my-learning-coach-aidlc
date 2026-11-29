// Request body schemas for C2 and C3 (NFR1.8): types, lengths from entities.md and allowed
// values are checked before any logic. Unknown fields are stripped (contracts: readers ignore
// fields they do not know). Messages are shown to the user, so they are in Spanish.
import { z } from 'zod';
import { CAPS, LIMITS, type PomodoroPhase } from './entities';
import { isValidClosingNote } from './closingNote';
import { CYCLES, PHASES, isValidClockState } from './pomodoro';

/** NFR3.5/NFR1.14: at most 40 milestones per goal, also when creating it. */
export const MAX_MILESTONES = CAPS.milestonesPerGoal;
/** Upper bound of milestone ids accepted when closing a session (a goal has at most 40). */
export const MAX_COMPLETED_MILESTONES = CAPS.milestonesPerGoal;
/** Sanity bound for the work time sent by the browser (24 h). */
export const MAX_WORK_SECONDS = 24 * 60 * 60;

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True for a real calendar date written as `YYYY-MM-DD`. */
export function isCalendarDate(value: string): boolean {
  const match = DATE_PATTERN.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function requiredText(max: number, missing: string, tooLong: string) {
  return z
    .string({ error: missing })
    .trim()
    .min(1, { error: missing })
    .max(max, { error: tooLong });
}

function calendarDate(message: string) {
  return z.string({ error: message }).refine(isCalendarDate, { error: message });
}

const identifier = z.string().regex(ID_PATTERN, { error: 'Identificador inválido.' });

export const createGoalSchema = z.object({
  name: requiredText(
    LIMITS.goalName,
    'Escribe el nombre de la meta.',
    `El nombre admite hasta ${LIMITS.goalName} caracteres.`,
  ),
  doneDefinition: requiredText(
    LIMITS.doneDefinition,
    'Escribe qué significa terminar esta meta.',
    `La definición admite hasta ${LIMITS.doneDefinition} caracteres.`,
  ),
  deadline: calendarDate('Elige una fecha límite válida.'),
  milestones: z
    .array(
      z
        .string({ error: 'Cada hito debe ser un texto.' })
        .trim()
        .max(LIMITS.milestoneTitle, {
          error: `Cada hito admite hasta ${LIMITS.milestoneTitle} caracteres.`,
        }),
      { error: 'Agrega al menos un hito.' },
    )
    .transform((titles) => titles.filter((title) => title.length > 0))
    .pipe(
      z
        .array(z.string())
        .min(1, { error: 'Agrega al menos un hito.' })
        .max(MAX_MILESTONES, { error: `Puedes agregar hasta ${MAX_MILESTONES} hitos.` }),
    ),
  confirmReplace: z.boolean().optional(),
});

/** U3 (NFR1.19): the id of a browser tab, `crypto.randomUUID()` of each page load. */
const tabId = () => z.uuid({ error: 'El identificador de la pestaña no es válido.' });

export const startSessionSchema = z.object({
  todayGoal: requiredText(
    LIMITS.todayGoal,
    'Escribe la meta de hoy para empezar.',
    `La meta de hoy admite hasta ${LIMITS.todayGoal} caracteres.`,
  ),
  sourceId: identifier.nullable().optional(),
  /** U3 (NFR2.15): the tab that starts the session owns it. Optional: additive to C3. */
  tabId: tabId().optional(),
});

export const patchSessionSchema = z.object({
  notes: z
    .string({ error: 'Las notas deben ser texto.' })
    .max(LIMITS.notes, { error: `Las notas admiten hasta ${LIMITS.notes} caracteres.` })
    .optional(),
  workSecondsAccumulated: z
    .number({ error: 'El tiempo debe ser un número.' })
    .int({ error: 'El tiempo debe ser un número entero.' })
    .min(0, { error: 'El tiempo no puede ser negativo.' })
    .max(MAX_WORK_SECONDS, { error: 'El tiempo supera el máximo permitido.' })
    .optional(),
  clientUpdatedAt: z.iso.datetime({ offset: true, error: 'Fecha y hora inválidas.' }).optional(),
});

const CLOCK_INCOMPLETE = 'Envía la fase, el ciclo y los segundos restantes juntos.';
const CLOCK_INVALID = 'El estado del Pomodoro no es válido.';

/**
 * U3 (NFR1.19, NFR9.5): body of `PATCH /api/sessions/{id}` since U3. It adds the clock state of
 * BR9.2 and BR9.4, the tab (`tabId`, required) and the revision it knows (`baseRevision`,
 * required), and `takeOver` (BR10.5). The phase, cycle and remaining seconds travel together and
 * must fit the Pomodoro sequence (pomodoro.ts).
 */
export const autosaveSessionSchema = patchSessionSchema
  .extend({
    pomodoroPhase: z
      .enum(PHASES as [PomodoroPhase, ...PomodoroPhase[]], { error: CLOCK_INVALID })
      .optional(),
    pomodoroCycle: z
      .number({ error: CLOCK_INVALID })
      .int({ error: CLOCK_INVALID })
      .min(1, { error: CLOCK_INVALID })
      .max(CYCLES, { error: CLOCK_INVALID })
      .optional(),
    phaseRemainingSeconds: z
      .number({ error: CLOCK_INVALID })
      .int({ error: CLOCK_INVALID })
      .min(0, { error: CLOCK_INVALID })
      .optional(),
    paused: z.boolean({ error: 'paused debe ser verdadero o falso.' }).optional(),
    pauseReason: z
      .enum(['user', 'idleCheck', 'resume'], { error: 'Motivo de pausa inválido.' })
      .optional(),
    tabId: tabId(),
    baseRevision: z
      .number({ error: 'Falta la revisión de la sesión.' })
      .int({ error: 'La revisión debe ser un número entero.' })
      .min(0, { error: 'La revisión no puede ser negativa.' }),
    takeOver: z.boolean({ error: 'takeOver debe ser verdadero o falso.' }).optional(),
  })
  .superRefine((body, context) => {
    const parts = [body.pomodoroPhase, body.pomodoroCycle, body.phaseRemainingSeconds];
    const given = parts.filter((part) => part !== undefined).length;
    if (given === 0) return;
    if (given < parts.length) {
      context.addIssue({ code: 'custom', path: ['pomodoroPhase'], message: CLOCK_INCOMPLETE });
      return;
    }
    const state = {
      phase: body.pomodoroPhase as PomodoroPhase,
      cycle: body.pomodoroCycle as number,
      remainingSeconds: body.phaseRemainingSeconds as number,
    };
    if (!isValidClockState(state)) {
      context.addIssue({ code: 'custom', path: ['phaseRemainingSeconds'], message: CLOCK_INVALID });
    }
  });

export const closeSessionSchema = z.object({
  closingNote: z
    .string({ error: 'Escribe al menos una línea para cerrar la sesión.' })
    .trim()
    .max(LIMITS.closingNote, {
      error: `La nota de cierre admite hasta ${LIMITS.closingNote} caracteres.`,
    })
    .refine(isValidClosingNote, { error: 'Escribe al menos una línea para cerrar la sesión.' }),
  goalMet: z.boolean({ error: 'Responde si cumpliste la meta de hoy.' }),
  closedLocalDay: calendarDate('Día local inválido.'),
  completedMilestoneIds: z
    .array(identifier)
    .max(MAX_COMPLETED_MILESTONES, { error: 'Demasiados hitos.' })
    .default([]),
});

// ---- U2 (NFR1.14): one schema per new route, checked before any logic. ----

const NOTHING_TO_SAVE = 'No hay cambios para guardar.';

const goalName = () =>
  requiredText(
    LIMITS.goalName,
    'Escribe el nombre de la meta.',
    `El nombre admite hasta ${LIMITS.goalName} caracteres.`,
  );

/** PATCH /api/goals/{goalId}: partial; only the fields that arrive are validated (BR5.1). */
export const patchGoalSchema = z
  .object({
    name: goalName().optional(),
    doneDefinition: requiredText(
      LIMITS.doneDefinition,
      'Escribe qué significa terminar esta meta.',
      `La definición admite hasta ${LIMITS.doneDefinition} caracteres.`,
    ).optional(),
    deadline: calendarDate('Elige una fecha límite válida.').optional(),
  })
  .refine(
    (patch) =>
      patch.name !== undefined ||
      patch.doneDefinition !== undefined ||
      patch.deadline !== undefined,
    { error: NOTHING_TO_SAVE },
  );

const milestoneTitle = () =>
  requiredText(
    LIMITS.milestoneTitle,
    'Escribe el hito.',
    `Cada hito admite hasta ${LIMITS.milestoneTitle} caracteres.`,
  );

export const addMilestoneSchema = z.object({ title: milestoneTitle() });

/** PATCH of a milestone: rename (`title`), mark or unmark (`completed`), or both. */
export const patchMilestoneSchema = z
  .object({
    title: milestoneTitle().optional(),
    completed: z.boolean({ error: 'Indica si el hito está completado.' }).optional(),
  })
  .refine((patch) => patch.title !== undefined || patch.completed !== undefined, {
    error: NOTHING_TO_SAVE,
  });

export const addSourceSchema = z.object({
  name: requiredText(
    LIMITS.sourceName,
    'Escribe el nombre de la fuente.',
    `El nombre de la fuente admite hasta ${LIMITS.sourceName} caracteres.`,
  ),
});

export const addInterestSchema = z.object({
  title: requiredText(
    LIMITS.interestTitle,
    'Escribe el interés antes de agregarlo.',
    `El interés admite hasta ${LIMITS.interestTitle} caracteres.`,
  ),
});

/** Activating a waiting goal or an interest, and creating with a replacement (BR6.4). */
export const activateSchema = z.object({
  confirmReplace: z.boolean({ error: 'confirmReplace debe ser verdadero o falso.' }).optional(),
});

/** Query of GET /api/goals. */
export const listGoalsQuerySchema = z.object({
  status: z.enum(['waiting', 'finished'], { error: 'El estado debe ser waiting o finished.' }),
});

export type PatchGoalInput = z.infer<typeof patchGoalSchema>;
export type AddMilestoneInput = z.infer<typeof addMilestoneSchema>;
export type PatchMilestoneInput = z.infer<typeof patchMilestoneSchema>;
export type AddSourceInput = z.infer<typeof addSourceSchema>;
export type AddInterestInput = z.infer<typeof addInterestSchema>;
export type ActivateInput = z.infer<typeof activateSchema>;

export type CreateGoalInput = z.infer<typeof createGoalSchema>;
export type StartSessionInput = z.infer<typeof startSessionSchema>;
export type PatchSessionInput = z.infer<typeof patchSessionSchema>;
export type AutosaveSessionInput = z.infer<typeof autosaveSessionSchema>;
export type CloseSessionInput = z.infer<typeof closeSessionSchema>;

export type ParseResult<T> = { ok: true; data: T } | { ok: false; fields: Record<string, string> };

/** Validates a body and returns either typed data or one message per failing field. */
export function parseBody<T>(schema: z.ZodType<T>, body: unknown): ParseResult<T> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, fields: { body: 'El cuerpo de la petición debe ser un objeto JSON.' } };
  }
  const result = schema.safeParse(body);
  if (result.success) return { ok: true, data: result.data };
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const field = issue.path.length > 0 ? String(issue.path[0]) : 'body';
    fields[field] ??= issue.message;
  }
  return { ok: false, fields };
}
