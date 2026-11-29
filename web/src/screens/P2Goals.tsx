// P2 Metas, complete (U2: W7-W11, US2.2-US2.6). Loaded with React.lazy in its own chunk
// together with ConfirmDialog (NFR5.9). Without an active goal it shows the create form of U1
// with the waitlist and the finished goals below; with one it shows the editor, the sources,
// the "En espera" list, "Metas terminadas" and "Crear meta macro" (which asks to move the
// active goal to the waitlist, BR6.4).
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, LOAD_FAILED_MESSAGE, type ApiClient } from '../api/client';
import type { FinishedGoal, Goal, WaitlistItem } from '../api/types';
import P2GoalForm from './P2GoalForm';
import {
  ActiveGoalEditor,
  FinishedSection,
  SourcesSection,
  WaitlistSection,
} from './P2GoalsSections';

export interface P2GoalsProps {
  api: ApiClient;
  /** After creating a goal: back to Inicio, like U1. */
  onSaved: () => void;
  onBack: () => void;
}

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | {
      kind: 'ready';
      goal: Goal | null;
      waitlist: WaitlistItem[] | null;
      finished: FinishedGoal[] | null;
    };

function ListLoadError({ onRetry, testId }: { onRetry: () => void; testId: string }) {
  return (
    <div className="card" role="alert" data-testid={testId}>
      <p className="error-text">{LOAD_FAILED_MESSAGE}</p>
      <button type="button" className="button-secondary" onClick={onRetry}>
        Reintentar
      </button>
    </div>
  );
}

const settledValue = <T,>(result: PromiseSettledResult<T>): T | null =>
  result.status === 'fulfilled' ? result.value : null;

export default function P2Goals({ api, onSaved, onBack }: P2GoalsProps) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [creating, setCreating] = useState(false);
  const nameRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const [goal, waitlist, finished] = await Promise.allSettled([
      api.getActiveGoal(),
      api.getWaitlist(),
      api.listFinishedGoals(),
    ]);
    if (goal.status === 'rejected') {
      const reason: unknown = goal.reason;
      console.error('Goals load failed', reason instanceof ApiError ? reason.code : 'UNKNOWN');
      setState({ kind: 'error' });
      return;
    }
    setState({
      kind: 'ready',
      goal: goal.value,
      waitlist: settledValue(waitlist),
      finished: settledValue(finished),
    });
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  const hasGoal = state.kind === 'ready' && state.goal !== null;
  useEffect(() => {
    // interaction-spec.md: P2 starts on the goal name.
    if (hasGoal && !creating) nameRef.current?.querySelector('input')?.focus();
  }, [hasGoal, creating]);

  if (state.kind === 'loading') {
    return (
      <main className="screen" data-testid="screen-p2" aria-busy="true">
        <h1>Metas</h1>
        <div role="status">
          <span className="visually-hidden">Cargando tus metas...</span>
          <div className="skeleton" />
        </div>
      </main>
    );
  }
  if (state.kind === 'error') {
    return (
      <main className="screen" data-testid="screen-p2">
        <h1>Metas</h1>
        <ListLoadError onRetry={() => void load()} testId="goals-load-error" />
      </main>
    );
  }

  const lists = (
    <>
      {state.waitlist ? (
        <WaitlistSection
          api={api}
          items={state.waitlist}
          activeGoal={state.goal}
          onChanged={load}
        />
      ) : (
        <ListLoadError onRetry={() => void load()} testId="goals-waitlist-load-error" />
      )}
      {state.finished ? (
        <FinishedSection api={api} goals={state.finished} />
      ) : (
        <ListLoadError onRetry={() => void load()} testId="goals-finished-load-error" />
      )}
    </>
  );

  if (!state.goal) {
    return (
      <P2GoalForm api={api} onSaved={onSaved} onBack={onBack}>
        {lists}
      </P2GoalForm>
    );
  }

  if (creating) {
    return (
      <P2GoalForm
        api={api}
        currentGoalName={state.goal.name}
        backLabel="< Volver a Metas"
        onSaved={onSaved}
        onBack={() => setCreating(false)}
      />
    );
  }

  const goal = state.goal;
  const replaceGoal = (next: Goal) =>
    setState((current) => (current.kind === 'ready' ? { ...current, goal: next } : current));

  return (
    <main className="screen" data-testid="screen-p2">
      <div className="row">
        <button
          type="button"
          className="button-link"
          onClick={onBack}
          data-testid="goals-back-button"
        >
          &lt; Volver al inicio
        </button>
      </div>
      <h1>Metas</h1>
      <div ref={nameRef}>
        <ActiveGoalEditor
          key={goal.goalId}
          api={api}
          goal={goal}
          onChange={replaceGoal}
          onFinished={() => void load()}
        />
      </div>
      <SourcesSection api={api} goal={goal} onChange={replaceGoal} />
      {lists}
      <div className="row">
        <button
          type="button"
          className="button-secondary"
          onClick={() => setCreating(true)}
          data-testid="goals-create-goal-button"
        >
          Crear meta macro
        </button>
      </div>
    </main>
  );
}
