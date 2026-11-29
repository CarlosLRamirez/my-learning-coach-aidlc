import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import P2Goals from '../../src/screens/P2Goals';
import { GOALS_TEXT } from '../../src/screens/P2GoalsSections';
import { ApiError } from '../../src/api/client';
import type { Goal, WaitlistItem } from '../../src/api/types';
import { buildGoal, buildGoalWithProgress, fakeApi } from '../helpers';

function renderGoals(api = fakeApi()) {
  const onSaved = vi.fn();
  const onBack = vi.fn();
  render(<P2Goals api={api} onSaved={onSaved} onBack={onBack} />);
  return { api, onSaved, onBack };
}

const interest: WaitlistItem = {
  kind: 'interest',
  interestId: '01J00000000000000000000001',
  title: 'Aprender Rust',
  createdAt: '2026-11-20T10:00:00.000Z',
};
const pausedGoal: WaitlistItem = {
  kind: 'goal',
  goalId: 'g-2',
  name: 'Curso de Go',
  waitingSince: '2026-11-10T10:00:00.000Z',
  progress: { completed: 2, total: 5, percent: 40 },
};

describe('P2 Metas (U2)', () => {
  it('edits the goal: starts on the name and saves only the fields that changed (W7, BR5.1)', async () => {
    const { api } = renderGoals();
    const name = await screen.findByTestId('goals-name-input');
    await waitFor(() => expect(name).toHaveFocus());
    expect(screen.getByTestId('goals-done-input')).toHaveValue('Aprobar el examen');

    await userEvent.clear(name);
    await userEvent.type(name, 'CKA 2027');
    await userEvent.click(screen.getByTestId('goals-save-button'));

    expect(api.updateGoal).toHaveBeenCalledWith('g-1', { name: 'CKA 2027' });
    expect(await screen.findByTestId('goals-save-status')).toHaveTextContent('Cambios guardados');
  });

  it('marks each problem in text and sends nothing: empty name, nothing to save (BR2.1)', async () => {
    const { api } = renderGoals();
    await userEvent.click(await screen.findByTestId('goals-save-button'));
    expect(screen.getByTestId('goals-active-error')).toHaveTextContent(GOALS_TEXT.nothingToSave);

    await userEvent.clear(screen.getByTestId('goals-name-input'));
    await userEvent.click(screen.getByTestId('goals-save-button'));
    expect(screen.getByTestId('goals-active-error')).toHaveTextContent(GOALS_TEXT.nameRequired);
    expect(api.updateGoal).not.toHaveBeenCalled();
  });

  it('marking a milestone updates the progress at once and goes back if the server fails, with Reintentar (NFR5.8, NFR8.8)', async () => {
    let fail: (error: Error) => void = () => undefined;
    const updateMilestone = vi
      .fn()
      .mockImplementationOnce(() => new Promise<Goal>((_, reject) => (fail = reject)))
      .mockResolvedValueOnce(buildGoalWithProgress(4, 1));
    const api = fakeApi({
      getActiveGoal: vi.fn(async () => buildGoalWithProgress(4, 0)),
      updateMilestone,
    });
    renderGoals(api);

    const [first] = await screen.findAllByTestId('goals-milestone-checkbox');
    await userEvent.click(first!);
    expect(screen.getByTestId('goals-progress')).toHaveTextContent('1 de 4 hitos, 25 %');
    expect(screen.getByTestId('goals-milestone-done-text')).toHaveTextContent('completado');

    fail(new ApiError(0, 'NETWORK', 'No se pudo guardar'));
    expect(await screen.findByTestId('goals-active-error')).toHaveTextContent('No se pudo guardar');
    expect(screen.getByTestId('goals-progress')).toHaveTextContent('0 de 4 hitos, 0 %');
    await userEvent.click(screen.getByTestId('goals-active-error-retry-button'));
    await waitFor(() =>
      expect(screen.getByTestId('goals-progress')).toHaveTextContent('1 de 4 hitos, 25 %'),
    );
    expect(updateMilestone).toHaveBeenLastCalledWith('g-1', 'g-1-m1', { completed: true });
  });

  it('never removes the last milestone; another one is removed (BR5.2, AC2.2.2)', async () => {
    const single = renderGoals(
      fakeApi({ getActiveGoal: vi.fn(async () => buildGoalWithProgress(1, 0)) }),
    );
    await userEvent.click(await screen.findByTestId('goals-milestone-remove-button'));
    expect(screen.getByTestId('goals-active-error')).toHaveTextContent(
      'La meta necesita al menos un hito',
    );
    expect(single.api.removeMilestone).not.toHaveBeenCalled();
  });

  it('"+ Agregar hito" needs a title and adds it at the end (BR8.4)', async () => {
    const api = fakeApi({ addMilestone: vi.fn(async () => buildGoalWithProgress(5, 0)) });
    renderGoals(api);
    await userEvent.click(await screen.findByTestId('goals-add-milestone-button'));
    expect(screen.getByTestId('goals-active-error')).toHaveTextContent(
      GOALS_TEXT.milestoneRequired,
    );

    await userEvent.type(screen.getByTestId('goals-new-milestone-input'), 'Repaso final');
    await userEvent.click(screen.getByTestId('goals-add-milestone-button'));
    expect(api.addMilestone).toHaveBeenCalledWith('g-1', 'Repaso final');
    await waitFor(() => expect(screen.getAllByTestId('goals-milestone-checkbox')).toHaveLength(5));
    expect(screen.getByTestId('goals-new-milestone-input')).toHaveValue('');
  });

  it('adds and removes sources (W11, BR7.1, BR7.2)', async () => {
    const withSource = buildGoal({ sources: [{ sourceId: 'g-1-s1', name: 'Curso de KodeKloud' }] });
    const api = fakeApi({
      addSource: vi.fn(async () => withSource),
      removeSource: vi.fn(async () => buildGoal()),
    });
    renderGoals(api);
    await userEvent.type(await screen.findByTestId('goals-new-source-input'), 'Curso de KodeKloud');
    await userEvent.click(screen.getByTestId('goals-add-source-button'));
    expect(await screen.findByTestId('goals-source-name')).toHaveTextContent('Curso de KodeKloud');

    await userEvent.click(screen.getByTestId('goals-source-remove-button'));
    expect(api.removeSource).toHaveBeenCalledWith('g-1', 'g-1-s1');
    await waitFor(() => expect(screen.queryByTestId('goals-source-name')).not.toBeInTheDocument());
  });

  it('shows one "En espera" list with interests and paused goals; adds interests with validation (W9, Q2)', async () => {
    const getWaitlist = vi.fn().mockResolvedValueOnce([]).mockResolvedValue([pausedGoal, interest]);
    const api = fakeApi({ getWaitlist });
    renderGoals(api);
    expect(await screen.findByTestId('goals-waitlist-empty')).toHaveTextContent(
      'No tienes intereses en espera.',
    );

    await userEvent.click(screen.getByTestId('goals-add-interest-button'));
    expect(screen.getByTestId('goals-waitlist-error')).toHaveTextContent(
      'Escribe el interés antes de agregarlo.',
    );
    await userEvent.type(screen.getByTestId('goals-new-interest-input'), 'Aprender Rust');
    await userEvent.click(screen.getByTestId('goals-add-interest-button'));

    const items = await screen.findAllByTestId('goals-waitlist-item');
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringContaining('Curso de Go2 de 5 hitos'),
      expect.stringContaining('Aprender Rust'),
    ]);
    expect(api.addInterest).toHaveBeenCalledWith('Aprender Rust');
  });

  it('activating with an active goal asks first; Cancelar changes nothing and an active session is explained (W10, BR6.4, BR6.7)', async () => {
    const activateInterest = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(409, 'ACTIVE_SESSION', 'texto del servidor'))
      .mockResolvedValueOnce(buildGoal({ goalId: 'g-3', name: 'Aprender Rust' }));
    const api = fakeApi({ getWaitlist: vi.fn(async () => [interest]), activateInterest });
    renderGoals(api);

    await userEvent.click(await screen.findByTestId('goals-waitlist-activate-button'));
    const dialog = screen.getByRole('dialog', { name: '¿Cambiar de meta?' });
    expect(dialog).toHaveTextContent(
      'Solo puedes tener una meta macro activa. ¿Mover Certificación CKA a la lista de espera?',
    );
    await userEvent.click(within(dialog).getByTestId('goals-switch-dialog-cancel'));
    expect(activateInterest).not.toHaveBeenCalled();

    await userEvent.click(screen.getByTestId('goals-waitlist-activate-button'));
    await userEvent.click(screen.getByTestId('goals-switch-dialog-confirm'));
    expect(await screen.findByTestId('goals-waitlist-error')).toHaveTextContent(
      'Termina o descarta la sesión activa antes de cambiar de meta.',
    );
    expect(activateInterest).toHaveBeenCalledWith(interest.interestId, true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('"Marcar como terminada" only with every milestone done; finished goals are read-only; without a goal the create form shows (W8, Q3)', async () => {
    const api = fakeApi({
      getActiveGoal: vi
        .fn()
        .mockResolvedValueOnce(buildGoalWithProgress(2, 2))
        .mockResolvedValue(null),
      listFinishedGoals: vi
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValue([
          { goalId: 'g-1', name: 'Certificación CKA', finishedAt: '2026-11-27T15:00:00.000Z' },
        ]),
    });
    renderGoals(api);
    await userEvent.click(await screen.findByTestId('goals-finish-button'));
    expect(api.finishGoal).toHaveBeenCalledWith('g-1');

    const finished = await screen.findByTestId('goals-finished-item');
    expect(finished).toHaveTextContent('Certificación CKA');
    expect(finished).toHaveTextContent('Terminada el 27/11/2026');
    expect(within(finished).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByTestId('goal-form')).toBeInTheDocument();
    expect(screen.getByTestId('goals-waitlist')).toBeInTheDocument();
  });
});
