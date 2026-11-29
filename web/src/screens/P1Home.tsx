// P1 Inicio (W3, W4, BR2.2, BR3.1, BR4.1, BR4.2; U2: W8, W11, W12): reads the active goal and
// the last closing note in parallel, shows card skeletons meanwhile, and starts a session with
// today's goal and an optional source. U2 fills the slots of C6 with the same two reads (NFR5.6).
// U3 adds a third read in parallel, the active session, for the resumeBanner slot (W16, BR11.1).
// U4 adds the plant (W18): its own read, in parallel and with its own error state (NFR5.15).
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, LOAD_FAILED_MESSAGE, type ApiClient } from '../api/client';
import type { Goal, LastClosingNote, Session } from '../api/types';
import { PrimaryButton } from '../components/PrimaryButton';
import { errorMessage } from '../lib/errors';
import { formatDate, localDay } from '../lib/time';
import { reconcileStaleBuffers } from '../session/sessionSync';
import {
  DeadlineNoticeSlot,
  FinishProposalSlot,
  GoalProgressSlot,
  PlantSlot,
  ResumeBannerSlot,
  SourcePickerSlot,
  type PlantLoad,
} from '../slots';

export const HOME_TEXT = {
  noGoal: 'Aún no tienes una meta macro. Crea la primera para empezar.',
  noSessions: 'Todavía no hay sesiones. Tu primera nota de cierre aparecerá aquí.',
  todayGoalRequired: 'Escribe la meta de hoy para empezar',
  goalNotReady: 'Completa la fecha y al menos un hito para empezar',
  startFailed: 'No se pudo iniciar la sesión. Intenta de nuevo.',
  activateInterest: 'Activar un interés',
  finishedPrefix: 'Terminaste',
  finishedSuffix: 'Activa otra de tu lista de espera o crea una nueva.',
  finishWithSession: 'Termina o descarta la sesión activa antes de terminar la meta.',
} as const;

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | {
      kind: 'ready';
      goal: Goal | null;
      lastNote: LastClosingNote | null;
      activeSession: Session | null;
    };

export interface P1HomeProps {
  api: ApiClient;
  onCreateGoal: () => void;
  onSessionOpened: (session: Session) => void;
  /** Opens Metas (to activate an interest or to edit the date); defaults to onCreateGoal. */
  onOpenGoals?: () => void;
  /** U3 (BR11.2): Retomar; defaults to onSessionOpened. */
  onResumeSession?: (session: Session) => void;
  /** U3 (BR11.3): "Cerrarla ahora". */
  onCloseNow?: (session: Session) => void;
  /** U3: a message shown first, e.g. after a session ended in another tab. */
  notice?: string | null;
  /** U3: this page's tab, for its unsaved text and its old buffers. */
  tabId?: string;
}

/** U3 (W16): the active session is read with the goal; failing to read it never blocks Inicio. */
async function readActiveSession(api: ApiClient): Promise<Session | null> {
  try {
    return await api.getActiveSession();
  } catch (error) {
    console.error('Active session load failed', error instanceof ApiError ? error.code : 'UNKNOWN');
    return null;
  }
}

function TodayGoalForm({
  goal,
  api,
  onSessionOpened,
  focusOnMount,
}: { goal: Goal; focusOnMount: boolean } & Pick<P1HomeProps, 'api' | 'onSessionOpened'>) {
  const [todayGoal, setTodayGoal] = useState('');
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // With a session to resume, the focus goes to Retomar instead (interaction-spec.md).
    if (focusOnMount) inputRef.current?.focus();
  }, [focusOnMount]);

  const reason = !goal.readyToStudy
    ? HOME_TEXT.goalNotReady
    : todayGoal.trim().length === 0
      ? HOME_TEXT.todayGoalRequired
      : null;

  async function start() {
    if (reason || starting) return;
    setStarting(true);
    setError(null);
    try {
      const session = sourceId
        ? await api.startSession(todayGoal.trim(), sourceId)
        : await api.startSession(todayGoal.trim());
      onSessionOpened(session);
    } catch (failure) {
      setError(
        failure instanceof ApiError && failure.status < 500 && failure.status !== 0
          ? errorMessage(failure)
          : HOME_TEXT.startFailed,
      );
      setStarting(false);
    }
  }

  return (
    <section
      className="card screen"
      aria-labelledby="today-goal-label"
      data-testid="today-goal-card"
    >
      <div className="field">
        <label id="today-goal-label" htmlFor="today-goal-input">
          Meta de hoy
        </label>
        <input
          id="today-goal-input"
          ref={inputRef}
          type="text"
          maxLength={200}
          value={todayGoal}
          onChange={(event) => setTodayGoal(event.target.value)}
          data-testid="home-today-goal-input"
        />
      </div>
      <SourcePickerSlot goal={goal} value={sourceId} onChange={setSourceId} />
      <PrimaryButton
        label="Iniciar sesión de estudio"
        loading={starting}
        loadingLabel="Iniciando..."
        disabledReason={reason}
        onClick={start}
        testId="home-start-session-button"
      />
      <div role="alert">
        {error && (
          <p className="error-text" data-testid="home-start-error">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}

function NoGoalCard({
  finishedName,
  onCreateGoal,
  onOpenGoals,
}: {
  finishedName: string | null;
  onCreateGoal: () => void;
  onOpenGoals: () => void;
}) {
  return (
    <section className="card" data-testid="home-no-goal">
      {finishedName ? (
        <p data-testid="home-finished-text">
          {HOME_TEXT.finishedPrefix} {finishedName}. {HOME_TEXT.finishedSuffix}
        </p>
      ) : (
        <p>{HOME_TEXT.noGoal}</p>
      )}
      <div className="row">
        <PrimaryButton
          label="Crear meta macro"
          onClick={onCreateGoal}
          testId="home-create-goal-button"
        />
        <button
          type="button"
          className="button-secondary"
          onClick={onOpenGoals}
          data-testid="home-activate-interest-button"
        >
          {HOME_TEXT.activateInterest}
        </button>
      </div>
    </section>
  );
}

export default function P1Home({
  api,
  onCreateGoal,
  onSessionOpened,
  onOpenGoals,
  onResumeSession,
  onCloseNow,
  notice,
  tabId,
}: P1HomeProps) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [finishedName, setFinishedName] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);
  const [plant, setPlant] = useState<PlantLoad>({ kind: 'loading' });
  const openGoals = onOpenGoals ?? onCreateGoal;

  // U4 (W18, NFR5.15): the plant is read in parallel with the other reads and fails on its own.
  const loadPlant = useCallback(async () => {
    setPlant({ kind: 'loading' });
    try {
      const progress = await api.getProgress(localDay());
      setPlant({ kind: 'ready', plant: progress.plant });
    } catch (error) {
      console.error('Plant load failed', error instanceof ApiError ? error.code : 'UNKNOWN');
      setPlant({ kind: 'error' });
    }
  }, [api]);

  useEffect(() => {
    void loadPlant();
  }, [loadPlant]);

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    try {
      const [goal, lastNote, activeSession] = await Promise.all([
        api.getActiveGoal(),
        api.getLastClosingNote(),
        readActiveSession(api),
      ]);
      // U3 (NFR1.18): a buffer of a session that is no longer active becomes unsaved text.
      if (tabId) reconcileStaleBuffers(activeSession?.sessionId ?? null, tabId);
      setState({ kind: 'ready', goal, lastNote, activeSession });
    } catch (error) {
      // BR4.2: shown with Reintentar; a 401 is handled by the app (back to P0).
      console.error('Home load failed', error instanceof ApiError ? error.code : 'UNKNOWN');
      setState({ kind: 'error' });
    }
  }, [api, tabId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function finish(goal: Goal) {
    if (finishing) return;
    setFinishing(true);
    setFinishError(null);
    try {
      await api.finishGoal(goal.goalId);
      setFinishedName(goal.name);
      await load();
    } catch (failure) {
      setFinishError(errorMessage(failure, { ACTIVE_SESSION: HOME_TEXT.finishWithSession }));
    } finally {
      setFinishing(false);
    }
  }

  return (
    <main className="screen" data-testid="screen-p1" aria-busy={state.kind === 'loading'}>
      <h1 className="visually-hidden">Inicio</h1>
      <ResumeBannerSlot
        activeSession={state.kind === 'ready' ? state.activeSession : null}
        notice={notice ?? null}
        {...(tabId ? { tabId } : {})}
        onResume={onResumeSession ?? onSessionOpened}
        {...(onCloseNow ? { onCloseNow } : {})}
      />
      {state.kind === 'loading' && (
        <div data-testid="home-skeletons" role="status">
          <span className="visually-hidden">Cargando tus datos...</span>
          <div className="skeleton" />
          <div className="skeleton" />
        </div>
      )}
      {state.kind === 'error' && (
        <div className="card" role="alert" data-testid="home-load-error">
          <p className="error-text">{LOAD_FAILED_MESSAGE}</p>
          <button
            type="button"
            className="button-secondary"
            onClick={() => void load()}
            data-testid="home-retry-button"
          >
            Reintentar
          </button>
        </div>
      )}
      {state.kind === 'ready' && !state.goal && (
        <NoGoalCard
          finishedName={finishedName}
          onCreateGoal={onCreateGoal}
          onOpenGoals={openGoals}
        />
      )}
      {state.kind === 'ready' && state.goal && (
        <>
          <section className="card" aria-labelledby="goal-name" data-testid="home-goal-card">
            <p className="card-label">Meta macro</p>
            <h2 id="goal-name" data-testid="home-goal-name">
              {state.goal.name}
            </h2>
            <p data-testid="home-goal-deadline">Fecha límite: {formatDate(state.goal.deadline)}</p>
            <DeadlineNoticeSlot goal={state.goal} onEditDeadline={openGoals} />
            <GoalProgressSlot goal={state.goal} />
          </section>
          <FinishProposalSlot
            goal={state.goal}
            busy={finishing}
            onFinish={() => void finish(state.goal as Goal)}
          />
          <div role="alert">
            {finishError && (
              <p className="error-text" data-testid="home-finish-error">
                {finishError}
              </p>
            )}
          </div>
          <PlantSlot load={plant} onRetry={() => void loadPlant()} />
          <section className="card" aria-labelledby="where-left-title" data-testid="home-last-note">
            <h2 id="where-left-title">Dónde me quedé</h2>
            <p data-testid="home-last-note-text">
              {state.lastNote ? `“${state.lastNote.closingNote}”` : HOME_TEXT.noSessions}
            </p>
          </section>
          <TodayGoalForm
            goal={state.goal}
            api={api}
            onSessionOpened={onSessionOpened}
            focusOnMount={state.activeSession === null}
          />
        </>
      )}
    </main>
  );
}
