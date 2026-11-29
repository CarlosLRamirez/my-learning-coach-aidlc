// P4 Cierre (W6, BR3.4-BR3.7, BR3.9): today's goal, real time, closing note and the yes/no
// question; "Completar sesión" stays disabled with its reason until both are valid. While
// saving it reads "Guardando..." and ignores a second click. At most 3 actions (NFR6.1).
// U3: the time and notes come from the buffer when one is pending, and "Completar sesión" first
// waits for that buffer to be sent (BR11.3).
import { useEffect, useRef, useState } from 'react';
import { ApiError, type ApiClient } from '../api/client';
import type { Session } from '../api/types';
import { PrimaryButton } from '../components/PrimaryButton';
import { errorMessage } from '../lib/errors';
import { formatMinutes, localDay } from '../lib/time';
import { CloseMilestonesSlot } from '../slots';
import type { FlushOutcome } from '../session/sessionSync';

export const CLOSE_TEXT = {
  noteRequired: 'Escribe al menos una línea para cerrar la sesión.',
  answerRequired: 'Responde si cumpliste la meta de hoy.',
  failed: 'No se pudo guardar',
  // U3 (BR11.3): the buffer could not be sent yet; nothing is lost and the close waits.
  bufferOffline:
    'Sin conexión: tus notas siguen en este navegador. Completa la sesión al volver la conexión.',
  bufferUnauthorized: 'Entra de nuevo para completar la sesión; tus notas siguen guardadas aquí.',
  notActive: 'Esta sesión ya no está activa.',
} as const;

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/gu;
export const isValidClosingNote = (text: string) => (text.match(LETTER_OR_DIGIT)?.length ?? 0) >= 3;

export interface P4CloseProps {
  api: ApiClient;
  session: Session;
  workSeconds: number;
  onClosed: (session: Session) => void;
  /**
   * U3 (BR11.3, NFR6.3): sends the session's buffer and resolves when the server answered it.
   * "Completar sesión" waits for it; the close is not tried if the session is no longer active.
   */
  beforeClose?: () => Promise<FlushOutcome>;
  /** U3: the session ended elsewhere (SESSION_NOT_ACTIVE while sending the buffer). */
  onGone?: (message: string) => void;
}

/** The message for a buffer that could not be sent, or null when the close may go on. */
function bufferProblem(outcome: FlushOutcome): string | null {
  if (outcome === 'offline') return CLOSE_TEXT.bufferOffline;
  if (outcome === 'unauthorized') return CLOSE_TEXT.bufferUnauthorized;
  if (outcome === 'error') return CLOSE_TEXT.failed;
  return null; // saved, or taken by another tab: closing does not need to be the owner
}

export default function P4Close({
  api,
  session,
  workSeconds,
  onClosed,
  beforeClose,
  onGone,
}: P4CloseProps) {
  const [closingNote, setClosingNote] = useState('');
  const [goalMet, setGoalMet] = useState<boolean | null>(null);
  // U2 (BR8.2): milestones completed today; optional, so the close keeps 3 actions (NFR6.2).
  const [completedMilestoneIds, setCompletedMilestoneIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const noteRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    noteRef.current?.focus();
  }, []);

  const reason = !isValidClosingNote(closingNote)
    ? CLOSE_TEXT.noteRequired
    : goalMet === null
      ? CLOSE_TEXT.answerRequired
      : null;

  async function complete() {
    if (reason || inFlight.current || goalMet === null) return;
    inFlight.current = true;
    setSaving(true);
    setError(null);
    try {
      if (beforeClose) {
        const outcome = await beforeClose();
        if (outcome === 'gone') {
          onGone?.(CLOSE_TEXT.notActive);
          return;
        }
        const problem = bufferProblem(outcome);
        if (problem) {
          setError(problem);
          inFlight.current = false;
          setSaving(false);
          return;
        }
      }
      const closed = await api.closeSession(session.sessionId, {
        closingNote: closingNote.trim(),
        goalMet,
        closedLocalDay: localDay(new Date()),
        completedMilestoneIds,
      });
      onClosed(closed);
    } catch (failure) {
      setError(failure instanceof ApiError ? errorMessage(failure) : CLOSE_TEXT.failed);
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <main className="screen" data-testid="screen-p4">
      <h1>Cierre de sesión</h1>
      <section className="card row" style={{ justifyContent: 'space-between' }}>
        <p data-testid="close-today-goal">Meta de hoy: {session.todayGoal}</p>
        <p data-testid="close-time">Tiempo: {formatMinutes(workSeconds)}</p>
      </section>
      <section className="card screen">
        <div className="field">
          <label htmlFor="close-note">Nota de cierre (obligatoria, mínimo una línea)</label>
          <textarea
            id="close-note"
            ref={noteRef}
            maxLength={1000}
            value={closingNote}
            onChange={(event) => setClosingNote(event.target.value)}
            data-testid="close-note-input"
          />
        </div>
        <fieldset data-testid="close-goal-met">
          <legend>¿Cumpliste la meta de hoy?</legend>
          <label className="radio-option">
            <input
              type="radio"
              name="goal-met"
              checked={goalMet === true}
              onChange={() => setGoalMet(true)}
              data-testid="close-goal-met-yes"
            />
            Sí
          </label>
          <label className="radio-option">
            <input
              type="radio"
              name="goal-met"
              checked={goalMet === false}
              onChange={() => setGoalMet(false)}
              data-testid="close-goal-met-no"
            />
            No
          </label>
        </fieldset>
        <CloseMilestonesSlot
          session={session}
          api={api}
          selected={completedMilestoneIds}
          onChange={setCompletedMilestoneIds}
        />
        <PrimaryButton
          label="Completar sesión"
          loading={saving}
          loadingLabel="Guardando..."
          disabledReason={reason}
          onClick={complete}
          testId="close-complete-button"
        />
        <div role="alert">
          {error && (
            <p className="error-text" data-testid="close-error">
              {error}
            </p>
          )}
        </div>
      </section>
    </main>
  );
}
