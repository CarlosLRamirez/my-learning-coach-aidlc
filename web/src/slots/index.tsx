// UI slots of contract C6. U1 owns P1 and P4; other units only fill these slots.
// U2 fills goalProgress, deadlineNotice and sourcePicker (P1) and closeMilestones (P4), and adds
// the "Completaste todos los hitos" proposal of Q1. They ship with P1 and P4 (NFR5.9) and use
// only the goal that P1 already read, so Inicio makes no new request (NFR5.6).
// U4 fills the plant slot of P1 with the plant of C4.
import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import { ApiError, type ApiClient } from '../api/client';
import type { Goal, Milestone, PlantState, Session } from '../api/types';
import { UnsavedText } from '../components/UnsavedText';
import { daysOverdue } from '../lib/time';
import { PLANT_TEXT } from '../progress/plantText';

export const SLOT_TEXT = {
  noSource: 'Sin fuente',
  noSources: 'Sin fuentes',
  allDone: 'Completaste todos los hitos',
  finish: 'Marcar como terminada',
  editDeadline: 'Editar fecha',
  closeMilestonesLegend: 'Hitos completados hoy (opcional)',
} as const;

export const RESUME_TEXT = {
  title: 'Tienes una sesión a medias',
  resume: 'Retomar',
  closeNow: 'Cerrarla ahora',
} as const;

/**
 * P1, top of the screen (U3, BR11.1): "Tienes una sesión a medias" with Retomar (P3 in pause,
 * BR11.2) and "Cerrarla ahora" (P4, BR11.3). It comes first of every notice (C6); Retomar gets
 * the focus. Above it, the message of a session that ended in this tab or elsewhere, and below
 * it any text this tab could not save, to copy or discard.
 */
export function ResumeBannerSlot({
  activeSession,
  notice,
  tabId,
  onResume,
  onCloseNow,
}: {
  activeSession: Session | null;
  notice?: string | null;
  tabId?: string;
  onResume?: (session: Session) => void;
  onCloseNow?: (session: Session) => void;
}) {
  const resumeRef = useRef<HTMLButtonElement>(null);
  const hasSession = activeSession !== null;
  useEffect(() => {
    if (hasSession) resumeRef.current?.focus();
  }, [hasSession]);

  return (
    <>
      {notice && (
        <p role="status" className="notice warning-text" data-testid="home-notice">
          {notice}
        </p>
      )}
      {activeSession && (
        <section
          className="card notice"
          aria-labelledby="resume-banner-title"
          data-testid="resume-banner"
        >
          <h2 id="resume-banner-title" className="warning-text">
            {RESUME_TEXT.title}
          </h2>
          <p className="secondary-text">Meta de hoy: {activeSession.todayGoal}</p>
          <div className="row">
            <button
              ref={resumeRef}
              type="button"
              className="button-primary"
              onClick={() => onResume?.(activeSession)}
              data-testid="resume-banner-resume-button"
            >
              {RESUME_TEXT.resume}
            </button>
            <button
              type="button"
              className="button-secondary"
              onClick={() => onCloseNow?.(activeSession)}
              data-testid="resume-banner-close-now-button"
            >
              {RESUME_TEXT.closeNow}
            </button>
          </div>
        </section>
      )}
      {tabId && <UnsavedText tabId={tabId} />}
    </>
  );
}

/** P1, inside the goal card: real progress "N de M hitos, P %" (BR8.1). */
export function GoalProgressSlot({ goal }: { goal: Goal }) {
  const { completed, total, percent } = goal.progress;
  return (
    <div data-testid="goal-progress">
      <p className="secondary-text">
        {completed} de {total} hitos, {percent} %
      </p>
      <div className="progress-bar" aria-hidden="true">
        <div className="progress-bar-fill" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

/** P1, next to the deadline: overdue notice with a link to edit the date; nothing is blocked (BR5.4). */
export function DeadlineNoticeSlot({
  goal,
  today,
  onEditDeadline,
}: {
  goal: Goal;
  /** Local day `YYYY-MM-DD`; today's by default. */
  today?: string;
  onEditDeadline?: () => void;
}) {
  const days = daysOverdue(goal.deadline, today);
  if (days === 0) return null;
  return (
    <div className="notice row" data-testid="deadline-notice">
      <p className="warning-text">
        Fecha límite vencida hace {days} {days === 1 ? 'día' : 'días'}
      </p>
      {onEditDeadline && (
        <button
          type="button"
          className="button-link"
          onClick={onEditDeadline}
          data-testid="deadline-edit-button"
        >
          {SLOT_TEXT.editDeadline}
        </button>
      )}
    </div>
  );
}

/** U4 (NFR5.17): the plant illustrations travel in their own chunk, shared by P1 and P5. */
export const loadPlantFigure = () => import('../progress/PlantFigure');
const PlantFigure = lazy(loadPlantFigure);

export type PlantLoad =
  { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; plant: PlantState };

function PlantSkeleton() {
  return (
    <div className="skeleton" role="status" data-testid="plant-skeleton">
      <span className="visually-hidden">Cargando tu planta...</span>
    </div>
  );
}

/**
 * P1, under the goal (U4, W18, BR13.6): the plant with its level or "Se marchitó". Its read runs
 * in parallel with the other reads of Inicio; while it loads it shows a card skeleton, and if it
 * fails, "No pude cargar tu planta." with Reintentar, without touching the rest (NFR5.15, NFR8.14).
 */
export function PlantSlot({ load, onRetry }: { load: PlantLoad; onRetry: () => void }) {
  if (load.kind === 'loading') return <PlantSkeleton />;
  if (load.kind === 'error') {
    return (
      <div className="card" role="alert" data-testid="plant-load-error">
        <p className="error-text">{PLANT_TEXT.loadFailed}</p>
        <button
          type="button"
          className="button-secondary"
          onClick={onRetry}
          data-testid="plant-retry-button"
        >
          {PLANT_TEXT.retry}
        </button>
      </div>
    );
  }
  const withered = load.plant.state === 'withered';
  return (
    <section
      className={withered ? 'card notice plant-card' : 'card plant-card'}
      aria-label="Tu planta"
      data-testid="home-plant"
    >
      <Suspense fallback={<PlantSkeleton />}>
        <PlantFigure plant={load.plant} />
      </Suspense>
    </section>
  );
}

/** P1, next to "Meta de hoy": "Sin fuente" first, then the goal's sources (BR7.3). */
export function SourcePickerSlot({
  goal,
  value,
  onChange,
}: {
  goal: Goal;
  value: string | null;
  onChange: (sourceId: string | null) => void;
}) {
  const id = useId();
  const hasSources = goal.sources.length > 0;
  return (
    <div className="field">
      <label htmlFor={id}>Fuente</label>
      <select
        id={id}
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value || null)}
        data-testid="home-source-select"
      >
        <option value="">{hasSources ? SLOT_TEXT.noSource : SLOT_TEXT.noSources}</option>
        {goal.sources.map((source) => (
          <option key={source.sourceId} value={source.sourceId}>
            {source.name}
          </option>
        ))}
      </select>
    </div>
  );
}

/** P1 and P2 (Q1, BR5.5): proposed only with at least one milestone and all completed. */
export function canFinish(goal: Goal): boolean {
  return goal.milestones.length > 0 && goal.milestones.every((milestone) => milestone.completed);
}

/** P1: "Completaste todos los hitos" with "Marcar como terminada" (Q1, BR5.5). */
export function FinishProposalSlot({
  goal,
  busy,
  onFinish,
}: {
  goal: Goal;
  busy?: boolean;
  onFinish: () => void;
}) {
  if (!canFinish(goal)) return null;
  return (
    <section
      className="card notice"
      aria-labelledby="finish-proposal-title"
      data-testid="finish-proposal"
    >
      <h2 id="finish-proposal-title">{SLOT_TEXT.allDone}</h2>
      <p>¿Marcar {goal.name} como terminada?</p>
      <button
        type="button"
        className="button-primary"
        aria-disabled={busy ? true : undefined}
        onClick={() => {
          if (!busy) onFinish();
        }}
        data-testid="home-finish-goal-button"
      >
        {busy ? 'Guardando...' : SLOT_TEXT.finish}
      </button>
    </section>
  );
}

/**
 * P4, between Sí/No and "Completar sesión": optional checkboxes for the pending milestones of
 * the active goal (BR8.2, NFR6.2). They start unchecked; if the goal cannot be read the close
 * still works without them.
 */
export function CloseMilestonesSlot({
  api,
  selected,
  onChange,
}: {
  session: Session;
  api?: ApiClient;
  selected: readonly string[];
  onChange: (milestoneIds: string[]) => void;
}) {
  const [pending, setPending] = useState<Milestone[]>([]);

  useEffect(() => {
    let active = true;
    api
      ?.getActiveGoal()
      .then((goal) => {
        if (active) setPending(goal?.milestones.filter((milestone) => !milestone.completed) ?? []);
      })
      .catch((error: unknown) => {
        console.error(
          'Close milestones load failed',
          error instanceof ApiError ? error.code : 'UNKNOWN',
        );
      });
    return () => {
      active = false;
    };
  }, [api]);

  if (pending.length === 0) return null;

  function toggle(milestoneId: string, checked: boolean) {
    onChange(checked ? [...selected, milestoneId] : selected.filter((id) => id !== milestoneId));
  }

  return (
    <fieldset data-testid="close-milestones">
      <legend>{SLOT_TEXT.closeMilestonesLegend}</legend>
      {pending.map((milestone) => (
        <label className="checkbox-option" key={milestone.milestoneId}>
          <input
            type="checkbox"
            checked={selected.includes(milestone.milestoneId)}
            onChange={(event) => toggle(milestone.milestoneId, event.target.checked)}
            data-testid="close-milestone-checkbox"
          />
          {milestone.title}
        </label>
      ))}
    </fieldset>
  );
}
