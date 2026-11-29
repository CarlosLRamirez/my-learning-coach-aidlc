// P3 Sesión activa, complete since U3 (W13-W17): the Pomodoro with its phase and cycle in text
// and an aria-live region (BR9.1-BR9.6, NFR4.3), Pausar/Reanudar, the notes saved within 5 s by
// sessionSync with the 4-state indicator (BR10.1-BR10.5, NFR8.10), the source name (BR11.5),
// "Descartar sesión" with ConfirmDialog (BR12.1), "Esta sesión sigue en otra pestaña" with
// "Usar aquí" (BR10.4), "¿Sigues ahí?" after each long break (BR9.6), the phase tone (BR9.3) and
// "Terminar sesión", which opens P4 at once while the buffer is sent (NFR6.3).
import { useEffect, useReducer, useRef, useState } from 'react';
import { ApiError, type ApiClient } from '../api/client';
import type { Session } from '../api/types';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PrimaryButton } from '../components/PrimaryButton';
import { SaveIndicator } from '../components/SaveIndicator';
import { UnsavedText } from '../components/UnsavedText';
import { errorMessage } from '../lib/errors';
import { formatMinutes } from '../lib/time';
import {
  createPomodoroClock,
  formatClock,
  phaseLabel,
  type PomodoroClock,
} from '../session/pomodoroClock';
import { createPhaseSound, type PhaseSound } from '../session/phaseSound';
import {
  createSessionSync,
  pageTabId,
  stateFromSession,
  type SaveState,
  type SessionSync,
  type SyncSnapshot,
} from '../session/sessionSync';

export const SESSION_TEXT = {
  paused: 'En pausa',
  pause: 'Pausar',
  resume: 'Reanudar',
  discard: 'Descartar sesión',
  discardTitle: '¿Descartar esta sesión?',
  discardMessage: 'No contará como día estudiado.',
  discardOffline: 'Sin conexión: no se pudo descartar. Inténtalo al volver la conexión.',
  notActive: 'Esta sesión ya no está activa.',
  goneElsewhere:
    'Esta sesión ya se cerró o se descartó en otra pestaña. Tu texto no guardado está disponible para copiar.',
  taken: 'Esta sesión sigue en otra pestaña',
  takenMessage: 'Otra pestaña está guardando esta sesión. Aquí el reloj se detuvo.',
  useHere: 'Usar aquí',
  idleTitle: '¿Sigues ahí?',
  idleMessage: 'El Pomodoro está en pausa: nada cuenta como estudiado hasta que respondas.',
  stillHere: 'Sigo aquí',
  finish: 'Terminar sesión',
  noSource: 'Sin fuente',
  deletedSource: 'Fuente eliminada',
} as const;

const REPAINT_MS = 250;

export interface P3SessionProps {
  api: ApiClient;
  session: Session;
  /** Monotonic milliseconds; injectable for tests. */
  now?: () => number;
  /** Retomar (BR11.2): opens paused and takes the session over. */
  resume?: boolean;
  /** Changes every time the user signs in again: pending sends go out (BR12.3). */
  authEpoch?: number;
  tabId?: string;
  sound?: PhaseSound;
  /** Injectable for tests; localStorage by default. */
  storage?: Storage | null;
  /** "Terminar sesión": P4 with the local state; `sync` keeps sending the buffer meanwhile. */
  onFinished: (session: Session, workSeconds: number, sync?: SessionSync) => void;
  /** The session was discarded here. */
  onDiscarded?: () => void;
  /** The session ended elsewhere: back to Inicio with this message. */
  onGone?: (message: string) => void;
  /** The sync of this screen, so "Salir" can try to send what is pending (NFR1.18). */
  onSyncReady?: (sync: SessionSync) => void;
}

function sourceText(session: Session): string {
  if (session.sourceName) return session.sourceName;
  return session.sourceId ? SESSION_TEXT.deletedSource : SESSION_TEXT.noSource;
}

/** The state P3 opens with: the newer buffer if any (BR11.2), paused on a resume. */
function openingState(session: Session, sync: SessionSync, opensPaused: boolean): SaveState {
  const base = sync.pendingState() ?? stateFromSession(session);
  if (!opensPaused || base.paused) return base;
  return { ...base, paused: true, pauseReason: 'resume' };
}

function clockFrom(state: SaveState, now?: () => number): PomodoroClock {
  return createPomodoroClock({
    initial: {
      phase: state.phase,
      cycle: state.cycle,
      remainingSeconds: state.remainingSeconds,
      workSeconds: state.workSeconds,
      paused: state.paused,
      ...(state.pauseReason ? { pauseReason: state.pauseReason } : {}),
    },
    ...(now ? { now } : {}),
  });
}

export default function P3Session(props: P3SessionProps) {
  const { api, session, now, onFinished } = props;
  const tabId = props.tabId ?? pageTabId();
  const handlers = useRef(props);
  handlers.current = props;
  const [, repaint] = useReducer((count: number) => count + 1, 0);
  const [syncState, setSyncState] = useState<SyncSnapshot>({
    status: 'idle',
    storageBlocked: false,
  });
  const [taken, setTaken] = useState(false);
  const [takenDialog, setTakenDialog] = useState(false);
  const [idleCheck, setIdleCheck] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const handedOver = useRef(false);
  const pendingDiscard = useRef(false);
  const notesRef = useRef<HTMLTextAreaElement>(null);

  const isOwner = session.ownerTabId === tabId;
  const opensPaused = props.resume === true || !isOwner;
  const [sync] = useState(() =>
    createSessionSync({
      api,
      session,
      tabId,
      ...(props.storage !== undefined ? { storage: props.storage } : {}),
      onChange: (snapshot) => setSyncState(snapshot),
      onTaken: () => {
        clockRef.current.pause('user');
        setTaken(true);
        setTakenDialog(true);
      },
      onGone: () => handlers.current.onGone?.(SESSION_TEXT.goneElsewhere),
      onAdopt: (server) => {
        // BR10.5: the stored notes were newer; this tab shows them, paused.
        const state = { ...stateFromSession(server), paused: true, pauseReason: 'resume' as const };
        notesValue.current = server.notes;
        setNotes(server.notes);
        clockRef.current = clockFrom(state, now);
      },
    }),
  );
  const [initial] = useState(() => openingState(session, sync, opensPaused));
  const [initialClock] = useState(() => clockFrom(initial, now));
  /** The clock on screen; replaced when a take-over adopts the server's state (BR10.5). */
  const clockRef = useRef<PomodoroClock>(initialClock);
  const [notes, setNotes] = useState(initial.notes);
  const notesValue = useRef(initial.notes);
  const [sound] = useState(() => props.sound ?? createPhaseSound());

  const currentState = (): SaveState => {
    const clock = clockRef.current.state();
    return {
      notes: notesValue.current,
      phase: clock.phase,
      cycle: clock.cycle,
      remainingSeconds: clock.remainingSeconds,
      workSeconds: clock.workSeconds,
      paused: clock.paused,
      ...(clock.pauseReason ? { pauseReason: clock.pauseReason } : {}),
    };
  };

  // Opening: focus the notes and, when this tab does not own the session, take it over in the
  // background so P3 shows at once (NFR5.12).
  useEffect(() => {
    notesRef.current?.focus();
    sync.start();
    handlers.current.onSyncReady?.(sync);
    if (!isOwner) void sync.takeOver(currentState());
    return () => {
      if (!handedOver.current) sync.dispose();
    };
    // The session of this screen never changes while it is mounted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The clock: repainted 4 times a second and recomputed when the tab comes back (NFR5.11).
  useEffect(() => {
    function tick() {
      const events = clockRef.current.advance();
      for (const event of events) {
        if (event.type === 'phase') {
          setAnnouncement(phaseLabel(event.phase, event.cycle));
          sound.play();
        } else {
          setIdleCheck(true);
        }
      }
      // NFR5.10: the clock is saved on its own events only (phase change, "¿Sigues ahí?").
      if (events.length > 0 && !taken) sync.update(currentState());
      repaint();
    }
    const interval = setInterval(tick, REPAINT_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [sync, sound, taken]);

  // BR9.3: browsers only allow sound after a user gesture; the tone loads on the first one.
  useEffect(() => {
    const prime = () => void sound.prime();
    document.addEventListener('pointerdown', prime, { once: true });
    document.addEventListener('keydown', prime, { once: true });
    return () => {
      document.removeEventListener('pointerdown', prime);
      document.removeEventListener('keydown', prime);
    };
  }, [sound]);

  // BR12.3: signed in again, so the pending save (and a pending discard) go out with their keys.
  const firstEpoch = useRef(props.authEpoch);
  useEffect(() => {
    if (props.authEpoch === firstEpoch.current) return;
    sync.retry();
    if (pendingDiscard.current) void discard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.authEpoch]);

  function changeNotes(value: string) {
    notesValue.current = value;
    setNotes(value);
    if (!taken) sync.update(currentState());
  }

  function togglePause() {
    const clock = clockRef.current;
    if (clock.state().paused) clock.resume();
    else clock.pause('user');
    sync.update(currentState());
    repaint();
  }

  function stillHere() {
    clockRef.current.resume();
    setIdleCheck(false);
    sync.update(currentState());
    repaint();
  }

  function finish() {
    if (handedOver.current) return;
    clockRef.current.pause('user'); // the time between Terminar and Completar is not studied
    const state = currentState();
    if (!taken) {
      sync.update(state);
      void sync.flush();
    }
    handedOver.current = true;
    onFinished(
      { ...session, notes: state.notes, workSecondsAccumulated: state.workSeconds },
      state.workSeconds,
      sync,
    );
  }

  async function takeHere() {
    setTakenDialog(false);
    const state = { ...currentState(), paused: true, pauseReason: 'resume' as const };
    const outcome = await sync.takeOver(state);
    if (outcome === 'saved') setTaken(false);
  }

  async function discard() {
    setDiscarding(true);
    setMessage(null);
    pendingDiscard.current = false;
    sync.suspend();
    try {
      await api.discardSession(session.sessionId);
      sync.release();
      handlers.current.onDiscarded?.();
    } catch (failure) {
      setDiscarding(false);
      if (failure instanceof ApiError && failure.status === 409) {
        sync.release();
        handlers.current.onGone?.(SESSION_TEXT.notActive);
        return;
      }
      sync.unsuspend();
      setConfirmDiscard(false);
      if (failure instanceof ApiError && failure.status === 401) {
        pendingDiscard.current = true; // retried with the same key after signing in
        return;
      }
      const offline = failure instanceof ApiError && failure.status === 0;
      setMessage(offline ? SESSION_TEXT.discardOffline : errorMessage(failure));
    }
  }

  const clock = clockRef.current.state();
  const phaseText = phaseLabel(clock.phase, clock.cycle);

  return (
    <main className="screen" data-testid="screen-p3">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h1 data-testid="session-today-goal">Meta de hoy: {session.todayGoal}</h1>
        <button
          type="button"
          className="button-danger"
          onClick={() => setConfirmDiscard(true)}
          data-testid="session-discard-button"
        >
          {SESSION_TEXT.discard}
        </button>
      </div>
      {message && (
        <p role="alert" className="error-text" data-testid="session-message">
          {message}
        </p>
      )}
      {taken && (
        <section className="card notice" role="alert" data-testid="session-taken">
          <p className="warning-text">{SESSION_TEXT.taken}</p>
          <button
            type="button"
            className="button-secondary"
            onClick={() => void takeHere()}
            data-testid="session-use-here-button"
          >
            {SESSION_TEXT.useHere}
          </button>
        </section>
      )}
      <section className="card pomodoro" aria-label="Pomodoro" data-testid="session-clock">
        <p aria-live="polite" className="pomodoro-phase" data-testid="session-phase">
          {phaseText}
        </p>
        {clock.paused && (
          <p className="warning-text" data-testid="session-paused">
            {SESSION_TEXT.paused}
          </p>
        )}
        <p
          role="timer"
          aria-label="Tiempo restante de la fase"
          className="pomodoro-time"
          data-testid="session-remaining"
        >
          {formatClock(clock.remainingSeconds)}
        </p>
        <span className="visually-hidden" aria-live="polite" data-testid="session-announcement">
          {announcement}
        </span>
        <button
          type="button"
          className="button-secondary"
          onClick={togglePause}
          disabled={taken}
          data-testid="session-pause-button"
        >
          {clock.paused ? SESSION_TEXT.resume : SESSION_TEXT.pause}
        </button>
      </section>
      <section className="card">
        <p data-testid="session-source">Fuente: {sourceText(session)}</p>
      </section>
      <section className="card field">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <label htmlFor="session-notes">Notas</label>
          <SaveIndicator
            status={syncState.status}
            errorCode={syncState.errorCode}
            storageBlocked={syncState.storageBlocked}
            onRetry={() => sync.retry()}
          />
        </div>
        <textarea
          id="session-notes"
          ref={notesRef}
          maxLength={20000}
          value={notes}
          onChange={(event) => changeNotes(event.target.value)}
          onBlur={() => sync.saveSoon()}
          data-testid="session-notes-input"
        />
      </section>
      <UnsavedText tabId={tabId} />
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <p data-testid="session-work-time">Tiempo estudiado: {formatMinutes(clock.workSeconds)}</p>
        <PrimaryButton
          label={SESSION_TEXT.finish}
          onClick={finish}
          testId="session-finish-button"
        />
      </div>
      {confirmDiscard && (
        <ConfirmDialog
          title={SESSION_TEXT.discardTitle}
          message={SESSION_TEXT.discardMessage}
          testId="session-discard-dialog"
          busy={discarding}
          onConfirm={() => void discard()}
          onCancel={() => setConfirmDiscard(false)}
        />
      )}
      {idleCheck && !confirmDiscard && (
        <ConfirmDialog
          title={SESSION_TEXT.idleTitle}
          message={SESSION_TEXT.idleMessage}
          confirmLabel={SESSION_TEXT.stillHere}
          cancelLabel={SESSION_TEXT.finish}
          onEscape={() => undefined}
          testId="session-idle-dialog"
          onConfirm={stillHere}
          onCancel={finish}
        />
      )}
      {takenDialog && !confirmDiscard && !idleCheck && (
        <ConfirmDialog
          title={SESSION_TEXT.taken}
          message={SESSION_TEXT.takenMessage}
          confirmLabel={SESSION_TEXT.useHere}
          testId="session-taken-dialog"
          onConfirm={() => void takeHere()}
          onCancel={() => setTakenDialog(false)}
        />
      )}
    </main>
  );
}
