// P5 Resultado (U4: W19, BR15.1, BR15.2, US6.1). Opens after "Completar sesión" in P4, in its
// own chunk, preloaded while P4 is open (NFR5.17). The real time comes from the close answer (C3),
// so it shows at once; the goal's new progress (C2) and the progress (C4) are read in parallel
// (NFR5.16). If they fail, the time stays and "No pude cargar tu avance." offers Reintentar: the
// session is already closed. With every milestone done it offers "Marcar la meta como terminada"
// with U2's operation and the same proposal text. "Volver al inicio" opens P1, which reads the
// note just saved as "dónde me quedé". The focus starts on "Volver al inicio".
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, type ApiClient } from '../api/client';
import type { Goal, ProgressView, Session } from '../api/types';
import { errorMessage } from '../lib/errors';
import { formatMinutes, localDay } from '../lib/time';
import { EVENT_MESSAGES, PLANT_TEXT } from '../progress/plantText';
import { StudyGrid } from '../progress/StudyGrid';
import { GoalProgressSlot, canFinish, loadPlantFigure } from '../slots';

const PlantFigure = lazy(loadPlantFigure);

export const RESULT_TEXT = {
  title: 'Sesión completada',
  home: 'Volver al inicio',
  allDone: 'Completaste todos los hitos',
  finish: 'Marcar la meta como terminada',
  finishWithSession: 'Termina o descarta la sesión activa antes de terminar la meta.',
} as const;

export interface P5ResultProps {
  api: ApiClient;
  /** The answer of `POST /api/sessions/{id}/close`. */
  session: Session;
  onHome: () => void;
}

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; goal: Goal | null; progress: ProgressView };

function FinishGoal({ api, goal }: { api: ApiClient; goal: Goal }) {
  const [busy, setBusy] = useState(false);
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function finish() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.finishGoal(goal.goalId);
      setFinished(true);
    } catch (failure) {
      setError(errorMessage(failure, { ACTIVE_SESSION: RESULT_TEXT.finishWithSession }));
    } finally {
      setBusy(false);
    }
  }

  if (finished) {
    return (
      <p role="status" className="success-text" data-testid="result-goal-finished">
        Terminaste {goal.name}.
      </p>
    );
  }
  return (
    <section
      className="card notice"
      aria-labelledby="result-finish-title"
      data-testid="result-finish-proposal"
    >
      <h2 id="result-finish-title">{RESULT_TEXT.allDone}</h2>
      <p>¿Marcar {goal.name} como terminada?</p>
      <button
        type="button"
        className="button-primary"
        aria-disabled={busy ? true : undefined}
        onClick={() => void finish()}
        data-testid="result-finish-goal-button"
      >
        {busy ? 'Guardando...' : RESULT_TEXT.finish}
      </button>
      <div role="alert">
        {error && (
          <p className="error-text" data-testid="result-finish-error">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}

export default function P5Result({ api, session, onHome }: P5ResultProps) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const homeRef = useRef<HTMLButtonElement>(null);
  const today = session.closedLocalDay ?? localDay();

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    try {
      const [goal, progress] = await Promise.all([api.getActiveGoal(), api.getProgress(today)]);
      setState({ kind: 'ready', goal, progress });
    } catch (error) {
      console.error('Result load failed', error instanceof ApiError ? error.code : 'UNKNOWN');
      setState({ kind: 'error' });
    }
  }, [api, today]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    homeRef.current?.focus();
  }, []);

  const lastEvent = state.kind === 'ready' ? state.progress.plant.lastEvent : undefined;

  return (
    <main className="screen" data-testid="screen-p5" aria-busy={state.kind === 'loading'}>
      <section className="card row" style={{ justifyContent: 'space-between' }}>
        <h1 style={{ margin: 0 }}>{RESULT_TEXT.title}</h1>
        <p data-testid="result-time">Tiempo: {formatMinutes(session.workSecondsAccumulated)}</p>
      </section>
      {state.kind === 'loading' && (
        <div role="status" data-testid="result-skeletons">
          <span className="visually-hidden">Cargando tu avance...</span>
          <div className="skeleton" />
          <div className="skeleton" />
        </div>
      )}
      {state.kind === 'error' && (
        <div className="card" role="alert" data-testid="result-load-error">
          <p className="error-text">{PLANT_TEXT.progressFailed}</p>
          <button
            type="button"
            className="button-secondary"
            onClick={() => void load()}
            data-testid="result-retry-button"
          >
            {PLANT_TEXT.retry}
          </button>
        </div>
      )}
      {state.kind === 'ready' && (
        <>
          {state.goal && (
            <section className="card" aria-labelledby="result-goal-name" data-testid="result-goal">
              <p className="card-label">Meta macro</p>
              <h2 id="result-goal-name">{state.goal.name}</h2>
              <GoalProgressSlot goal={state.goal} />
            </section>
          )}
          {state.goal && canFinish(state.goal) && <FinishGoal api={api} goal={state.goal} />}
          <section className="card plant-card" aria-labelledby="result-plant-message">
            <h2 id="result-plant-message" data-testid="result-plant-message">
              {lastEvent ? EVENT_MESSAGES[lastEvent] : RESULT_TEXT.title}
            </h2>
            <Suspense fallback={<div className="skeleton" />}>
              <PlantFigure plant={state.progress.plant} size="large" />
            </Suspense>
          </section>
          <StudyGrid days={state.progress.days} />
        </>
      )}
      <button
        ref={homeRef}
        type="button"
        className="button-primary"
        onClick={onHome}
        data-testid="result-home-button"
      >
        {RESULT_TEXT.home}
      </button>
    </main>
  );
}
