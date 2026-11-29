// Sections of P2 Metas (U2: W7-W11). Only P2Goals imports this module, so it travels in the P2
// chunk loaded with React.lazy (NFR5.9). Every error is shown in its section, in text, with
// Reintentar (NFR8.8); names are always rendered as text (NFR1.16).
// U4 (W22, BR15.3): each finished goal opens its milestones, read-only.
import { useRef, useState, type FormEvent } from 'react';
import { ApiError, type ApiClient } from '../api/client';
import type { FinishedGoal, Goal, WaitlistItem } from '../api/types';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { errorMessage } from '../lib/errors';
import { formatInstantDate } from '../lib/time';
import { PLANT_TEXT } from '../progress/plantText';
import { canFinish } from '../slots';
import { switchGoalMessage } from './P2GoalForm';

export const GOALS_TEXT = {
  lastMilestone: 'La meta necesita al menos un hito',
  milestoneRequired: 'Escribe el hito.',
  sourceRequired: 'Escribe el nombre de la fuente.',
  interestRequired: 'Escribe el interés antes de agregarlo.',
  nameRequired: 'Escribe el nombre de la meta.',
  doneRequired: 'Escribe qué significa terminar esta meta.',
  deadlineInvalid: 'Elige una fecha límite válida.',
  nothingToSave: 'No hay cambios para guardar.',
  saved: 'Cambios guardados',
  notReady:
    'Para iniciar sesiones, completa la definición de terminado, la fecha límite y al menos un hito.',
  emptyWaitlist: 'No tienes intereses en espera.',
  noSources: 'Aún no tienes fuentes.',
  noFinished: 'Aún no terminaste ninguna meta.',
  finishWithSession: 'Termina o descarta la sesión activa antes de terminar la meta.',
  switchTitle: '¿Cambiar de meta?',
} as const;

/** Runs one operation at a time; on failure keeps its message and a way to retry it. */
export function useAction() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [canRetry, setCanRetry] = useState(false);
  const retryRef = useRef<(() => Promise<void>) | null>(null);

  async function run(action: () => Promise<void>, overrides: Record<string, string> = {}) {
    retryRef.current = () => run(action, overrides);
    setBusy(true);
    setError(null);
    try {
      await action();
      retryRef.current = null;
      setCanRetry(false);
    } catch (failure) {
      setError(errorMessage(failure, overrides));
      setCanRetry(true);
    } finally {
      setBusy(false);
    }
  }

  /** A rule checked in the browser: shown like any error, nothing to retry. */
  function reject(message: string) {
    retryRef.current = null;
    setCanRetry(false);
    setError(message);
  }

  return {
    error,
    busy,
    canRetry,
    run,
    reject,
    retry: () => void retryRef.current?.(),
    clear: () => setError(null),
  };
}

type Action = ReturnType<typeof useAction>;

export function ActionError({ action, testId }: { action: Action; testId: string }) {
  return (
    <div role="alert">
      {action.error && (
        <div className="row">
          <p className="error-text" data-testid={testId}>
            {action.error}
          </p>
          {action.canRetry && (
            <button
              type="button"
              className="button-secondary"
              onClick={action.retry}
              data-testid={`${testId}-retry-button`}
            >
              Reintentar
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function withToggled(goal: Goal, milestoneId: string, completed: boolean): Goal {
  const milestones = goal.milestones.map((m) =>
    m.milestoneId === milestoneId ? { ...m, completed } : m,
  );
  const done = milestones.filter((m) => m.completed).length;
  const total = milestones.length;
  return {
    ...goal,
    milestones,
    progress: {
      completed: done,
      total,
      percent: total === 0 ? 0 : Math.floor((done * 100) / total),
    },
  };
}

interface EditorProps {
  api: ApiClient;
  goal: Goal;
  onChange: (goal: Goal) => void;
  onFinished: () => void;
}

/** W7, W8: the active goal, its milestones, "+ Agregar hito" and "Marcar como terminada". */
export function ActiveGoalEditor({ api, goal, onChange, onFinished }: EditorProps) {
  const [name, setName] = useState(goal.name);
  const [doneDefinition, setDoneDefinition] = useState(goal.doneDefinition ?? '');
  const [deadline, setDeadline] = useState(goal.deadline ?? '');
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [newMilestone, setNewMilestone] = useState('');
  const [status, setStatus] = useState('');
  const action = useAction();
  const latest = useRef(goal);
  latest.current = goal;

  function collectChanges() {
    const patch: { name?: string; doneDefinition?: string; deadline?: string } = {};
    if (!name.trim()) return { problem: GOALS_TEXT.nameRequired };
    if (name.trim() !== goal.name) patch.name = name.trim();
    if (doneDefinition.trim() !== (goal.doneDefinition ?? '')) {
      if (!doneDefinition.trim()) return { problem: GOALS_TEXT.doneRequired };
      patch.doneDefinition = doneDefinition.trim();
    }
    if (deadline !== (goal.deadline ?? '')) {
      if (!DATE.test(deadline)) return { problem: GOALS_TEXT.deadlineInvalid };
      patch.deadline = deadline;
    }
    const renamed = goal.milestones
      .map((m) => ({
        milestoneId: m.milestoneId,
        title: (titles[m.milestoneId] ?? m.title).trim(),
        was: m.title,
      }))
      .filter((m) => m.title !== m.was);
    if (renamed.some((m) => !m.title)) return { problem: GOALS_TEXT.milestoneRequired };
    return { patch, renamed };
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus('');
    const changes = collectChanges();
    if ('problem' in changes) return action.reject(changes.problem ?? '');
    const { patch, renamed } = changes;
    if (Object.keys(patch).length === 0 && renamed.length === 0) {
      return action.reject(GOALS_TEXT.nothingToSave);
    }
    void action.run(async () => {
      if (Object.keys(patch).length > 0) onChange(await api.updateGoal(goal.goalId, patch));
      for (const { milestoneId, title } of renamed) {
        onChange(await api.updateMilestone(goal.goalId, milestoneId, { title }));
      }
      setStatus(GOALS_TEXT.saved);
    });
  }

  function toggle(milestoneId: string, completed: boolean) {
    const previous = latest.current;
    // NFR5.8: the screen changes at once and goes back if the server says no.
    onChange(withToggled(previous, milestoneId, completed));
    void action.run(async () => {
      try {
        onChange(await api.updateMilestone(goal.goalId, milestoneId, { completed }));
      } catch (failure) {
        onChange(previous);
        throw failure;
      }
    });
  }

  function remove(milestoneId: string) {
    if (goal.milestones.length <= 1) return action.reject(GOALS_TEXT.lastMilestone);
    void action.run(async () => onChange(await api.removeMilestone(goal.goalId, milestoneId)));
  }

  function add() {
    const title = newMilestone.trim();
    if (!title) return action.reject(GOALS_TEXT.milestoneRequired);
    void action.run(async () => {
      onChange(await api.addMilestone(goal.goalId, title));
      setNewMilestone('');
    });
  }

  function finish() {
    void action.run(
      async () => {
        await api.finishGoal(goal.goalId);
        onFinished();
      },
      { ACTIVE_SESSION: GOALS_TEXT.finishWithSession },
    );
  }

  return (
    <section className="card screen" aria-labelledby="active-goal-title" data-testid="goals-active">
      <h2 id="active-goal-title" className="card-label">
        Meta macro activa
      </h2>
      <form className="screen" onSubmit={save} noValidate data-testid="goals-form">
        <div className="field">
          <label htmlFor="goals-name">Nombre</label>
          <input
            id="goals-name"
            type="text"
            maxLength={120}
            value={name}
            onChange={(event) => setName(event.target.value)}
            data-testid="goals-name-input"
          />
        </div>
        <div className="field">
          <label htmlFor="goals-done">Definición de terminado</label>
          <input
            id="goals-done"
            type="text"
            maxLength={500}
            value={doneDefinition}
            onChange={(event) => setDoneDefinition(event.target.value)}
            data-testid="goals-done-input"
          />
        </div>
        <div className="field">
          <label htmlFor="goals-deadline">Fecha límite</label>
          <input
            id="goals-deadline"
            type="date"
            value={deadline}
            onChange={(event) => setDeadline(event.target.value)}
            data-testid="goals-deadline-input"
          />
        </div>
        {!goal.readyToStudy && (
          <p className="warning-text" data-testid="goals-not-ready">
            {GOALS_TEXT.notReady}
          </p>
        )}
        <fieldset data-testid="goals-milestones">
          <legend>Hitos</legend>
          <p className="secondary-text" data-testid="goals-progress">
            {goal.progress.completed} de {goal.progress.total} hitos, {goal.progress.percent} %
          </p>
          <ul className="plain-list">
            {goal.milestones.map((milestone, index) => (
              <li className="milestone-row" key={milestone.milestoneId}>
                <input
                  id={`goals-milestone-done-${index}`}
                  type="checkbox"
                  checked={milestone.completed}
                  onChange={(event) => toggle(milestone.milestoneId, event.target.checked)}
                  data-testid="goals-milestone-checkbox"
                />
                <label className="visually-hidden" htmlFor={`goals-milestone-done-${index}`}>
                  Completado: {milestone.title}
                </label>
                <label className="visually-hidden" htmlFor={`goals-milestone-title-${index}`}>
                  Hito {index + 1}
                </label>
                <input
                  id={`goals-milestone-title-${index}`}
                  type="text"
                  maxLength={120}
                  value={titles[milestone.milestoneId] ?? milestone.title}
                  onChange={(event) =>
                    setTitles((current) => ({
                      ...current,
                      [milestone.milestoneId]: event.target.value,
                    }))
                  }
                  data-testid="goals-milestone-title-input"
                />
                {milestone.completed && (
                  <span className="success-text" data-testid="goals-milestone-done-text">
                    completado
                  </span>
                )}
                <button
                  type="button"
                  className="button-secondary"
                  onClick={() => remove(milestone.milestoneId)}
                  data-testid="goals-milestone-remove-button"
                >
                  Quitar<span className="visually-hidden"> {milestone.title}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="milestone-row">
            <label className="visually-hidden" htmlFor="goals-new-milestone">
              Nuevo hito
            </label>
            <input
              id="goals-new-milestone"
              type="text"
              maxLength={120}
              value={newMilestone}
              onChange={(event) => setNewMilestone(event.target.value)}
              data-testid="goals-new-milestone-input"
            />
            <button
              type="button"
              className="button-secondary"
              onClick={add}
              data-testid="goals-add-milestone-button"
            >
              + Agregar hito
            </button>
          </div>
        </fieldset>
        <div className="row">
          <button type="submit" className="button-primary" data-testid="goals-save-button">
            {action.busy ? 'Guardando...' : 'Guardar'}
          </button>
          {canFinish(goal) && (
            <button
              type="button"
              className="button-secondary"
              onClick={finish}
              data-testid="goals-finish-button"
            >
              Marcar como terminada
            </button>
          )}
        </div>
        <p aria-live="polite" className="success-text" data-testid="goals-save-status">
          {status}
        </p>
        <ActionError action={action} testId="goals-active-error" />
      </form>
    </section>
  );
}

/** W11: the sources of the active goal (BR7.1, BR7.2). */
export function SourcesSection({
  api,
  goal,
  onChange,
}: {
  api: ApiClient;
  goal: Goal;
  onChange: (goal: Goal) => void;
}) {
  const [name, setName] = useState('');
  const action = useAction();

  function add() {
    if (!name.trim()) return action.reject(GOALS_TEXT.sourceRequired);
    void action.run(async () => {
      onChange(await api.addSource(goal.goalId, name.trim()));
      setName('');
    });
  }

  return (
    <section className="card screen" aria-labelledby="sources-title" data-testid="goals-sources">
      <h2 id="sources-title" className="card-label">
        Fuentes
      </h2>
      {goal.sources.length === 0 ? (
        <p className="secondary-text">{GOALS_TEXT.noSources}</p>
      ) : (
        <ul className="plain-list">
          {goal.sources.map((source) => (
            <li className="row" key={source.sourceId}>
              <span data-testid="goals-source-name">{source.name}</span>
              <button
                type="button"
                className="button-secondary"
                onClick={() =>
                  void action.run(async () =>
                    onChange(await api.removeSource(goal.goalId, source.sourceId)),
                  )
                }
                data-testid="goals-source-remove-button"
              >
                Quitar<span className="visually-hidden"> {source.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="milestone-row">
        <label className="visually-hidden" htmlFor="goals-new-source">
          Nueva fuente
        </label>
        <input
          id="goals-new-source"
          type="text"
          maxLength={120}
          value={name}
          onChange={(event) => setName(event.target.value)}
          data-testid="goals-new-source-input"
        />
        <button
          type="button"
          className="button-secondary"
          onClick={add}
          data-testid="goals-add-source-button"
        >
          + Agregar fuente
        </button>
      </div>
      <ActionError action={action} testId="goals-sources-error" />
    </section>
  );
}

type Activation = { kind: 'interest' | 'goal'; id: string };

/** W9, W10: one "En espera" list with interests and paused goals (Q2, BR6.1-BR6.7). */
export function WaitlistSection({
  api,
  items,
  activeGoal,
  onChanged,
}: {
  api: ApiClient;
  items: WaitlistItem[];
  activeGoal: Goal | null;
  /** Reloads P2 after the list or the active goal changed. */
  onChanged: () => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [pending, setPending] = useState<Activation | null>(null);
  const action = useAction();

  function add() {
    if (!title.trim()) return action.reject(GOALS_TEXT.interestRequired);
    void action.run(async () => {
      await api.addInterest(title.trim());
      setTitle('');
      await onChanged();
    });
  }

  async function activate(target: Activation, confirmReplace: boolean) {
    await action.run(async () => {
      if (target.kind === 'interest') await api.activateInterest(target.id, confirmReplace);
      else await api.activateGoal(target.id, confirmReplace);
      await onChanged();
    });
    // Closed also on failure, so the message under the list is visible (NFR8.8).
    setPending(null);
  }

  function requestActivation(target: Activation) {
    // BR6.4: with an active goal, confirm first.
    if (activeGoal) setPending(target);
    else void activate(target, false);
  }

  return (
    <section className="card screen" aria-labelledby="waitlist-title" data-testid="goals-waitlist">
      <h2 id="waitlist-title" className="card-label">
        En espera
      </h2>
      {items.length === 0 ? (
        <p data-testid="goals-waitlist-empty">{GOALS_TEXT.emptyWaitlist}</p>
      ) : (
        <ul className="plain-list">
          {items.map((item) => {
            const id = item.kind === 'interest' ? item.interestId : item.goalId;
            const label = item.kind === 'interest' ? item.title : item.name;
            return (
              <li className="row" key={`${item.kind}-${id}`} data-testid="goals-waitlist-item">
                <span>{label}</span>
                {item.kind === 'goal' && (
                  <span className="secondary-text" data-testid="goals-waitlist-progress">
                    {item.progress.completed} de {item.progress.total} hitos
                  </span>
                )}
                <button
                  type="button"
                  className="button-secondary"
                  onClick={() => requestActivation({ kind: item.kind, id })}
                  data-testid="goals-waitlist-activate-button"
                >
                  Activar<span className="visually-hidden"> {label}</span>
                </button>
                {item.kind === 'interest' && (
                  <button
                    type="button"
                    className="button-secondary"
                    onClick={() =>
                      void action.run(async () => {
                        await api.removeInterest(id);
                        await onChanged();
                      })
                    }
                    data-testid="goals-waitlist-remove-button"
                  >
                    Quitar<span className="visually-hidden"> {label}</span>
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div className="milestone-row">
        <label className="visually-hidden" htmlFor="goals-new-interest">
          Nuevo interés
        </label>
        <input
          id="goals-new-interest"
          type="text"
          maxLength={120}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          data-testid="goals-new-interest-input"
        />
        <button
          type="button"
          className="button-secondary"
          onClick={add}
          data-testid="goals-add-interest-button"
        >
          + Agregar interés
        </button>
      </div>
      <ActionError action={action} testId="goals-waitlist-error" />
      {pending && activeGoal && (
        <ConfirmDialog
          title={GOALS_TEXT.switchTitle}
          message={switchGoalMessage(activeGoal.name)}
          testId="goals-switch-dialog"
          busy={action.busy}
          onCancel={() => {
            setPending(null);
            action.clear();
          }}
          onConfirm={() => void activate(pending, true)}
        />
      )}
    </section>
  );
}

type MilestonesLoad =
  { kind: 'closed' } | { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; goal: Goal };

/**
 * U4 (W22, BR15.3, Q3 B): one finished goal. Opening it reads the goal by id
 * (`GET /api/goals/{goalId}`) and lists its milestones with their state, read-only; if that
 * fails, "No pude cargar los hitos." with Reintentar, only inside this goal (NFR8.14).
 */
function FinishedGoalItem({ api, goal }: { api: ApiClient; goal: FinishedGoal }) {
  const [load, setLoad] = useState<MilestonesLoad>({ kind: 'closed' });

  async function read() {
    setLoad({ kind: 'loading' });
    try {
      setLoad({ kind: 'ready', goal: await api.getGoal(goal.goalId) });
    } catch (failure) {
      console.error(
        'Finished goal load failed',
        failure instanceof ApiError ? failure.code : 'UNKNOWN',
      );
      setLoad({ kind: 'error' });
    }
  }

  // A native disclosure (keyboard and screen reader included): the goal stays read-only, with no
  // action of its own; opening it only reads its milestones, once.
  return (
    <li className="finished-goal" data-testid="goals-finished-item">
      <details
        onToggle={(event) => {
          if (event.currentTarget.open && load.kind === 'closed') void read();
        }}
      >
        <summary className="finished-goal-summary" data-testid="goals-finished-open-button">
          <span>{goal.name}</span>{' '}
          <span className="secondary-text">Terminada el {formatInstantDate(goal.finishedAt)}</span>
        </summary>
        {load.kind === 'loading' && (
          <p role="status" className="secondary-text">
            Cargando los hitos...
          </p>
        )}
        {load.kind === 'error' && (
          <div role="alert" data-testid="goals-finished-milestones-error">
            <p className="error-text">{PLANT_TEXT.milestonesFailed}</p>
            <button
              type="button"
              className="button-secondary"
              onClick={() => void read()}
              data-testid="goals-finished-retry-button"
            >
              {PLANT_TEXT.retry}
            </button>
          </div>
        )}
        {load.kind === 'ready' && (
          <ul className="plain-list" aria-label={`Hitos de ${goal.name}`}>
            {load.goal.milestones.map((milestone) => (
              <li key={milestone.milestoneId} data-testid="goals-finished-milestone">
                <span aria-hidden="true">{milestone.completed ? '✓ ' : '○ '}</span>
                {milestone.title}
                <span className="visually-hidden">
                  {milestone.completed ? ', completado' : ', pendiente'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </details>
    </li>
  );
}

/** W8: read-only list of finished goals (BR5.7); since U4 each one opens its milestones (Q3 B). */
export function FinishedSection({ api, goals }: { api: ApiClient; goals: FinishedGoal[] }) {
  return (
    <section className="card screen" aria-labelledby="finished-title" data-testid="goals-finished">
      <h2 id="finished-title" className="card-label">
        Metas terminadas
      </h2>
      {goals.length === 0 ? (
        <p className="secondary-text">{GOALS_TEXT.noFinished}</p>
      ) : (
        <ul className="plain-list">
          {goals.map((goal) => (
            <FinishedGoalItem key={goal.goalId} api={api} goal={goal} />
          ))}
        </ul>
      )}
    </section>
  );
}
