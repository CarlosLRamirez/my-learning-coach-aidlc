import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import P1Home from '../../src/screens/P1Home';
import P4Close from '../../src/screens/P4Close';
import { DeadlineNoticeSlot, FinishProposalSlot, GoalProgressSlot } from '../../src/slots';
import { buildGoal, buildGoalWithProgress, buildSession, fakeApi } from '../helpers';

function renderHome(api = fakeApi()) {
  const onOpenGoals = vi.fn();
  render(
    <P1Home api={api} onCreateGoal={vi.fn()} onOpenGoals={onOpenGoals} onSessionOpened={vi.fn()} />,
  );
  return { api, onOpenGoals };
}

describe('C6 slots filled by U2', () => {
  it('goalProgress shows the real progress (BR8.1, AC3.1.1)', () => {
    render(<GoalProgressSlot goal={buildGoalWithProgress(4, 2)} />);
    expect(screen.getByTestId('goal-progress')).toHaveTextContent('2 de 4 hitos, 50 %');
  });

  it('deadlineNotice says how many days ago the deadline passed and offers "Editar fecha" (BR5.4)', async () => {
    const onEdit = vi.fn();
    const { rerender } = render(
      <DeadlineNoticeSlot
        goal={buildGoal({ deadline: '2026-11-17' })}
        today="2026-11-27"
        onEditDeadline={onEdit}
      />,
    );
    expect(screen.getByTestId('deadline-notice')).toHaveTextContent(
      'Fecha límite vencida hace 10 días',
    );
    await userEvent.click(screen.getByTestId('deadline-edit-button'));
    expect(onEdit).toHaveBeenCalledTimes(1);

    rerender(
      <DeadlineNoticeSlot goal={buildGoal({ deadline: '2026-11-27' })} today="2026-11-27" />,
    );
    expect(screen.queryByTestId('deadline-notice')).not.toBeInTheDocument();
  });

  it('sourcePicker lists "Sin fuente" first and the chosen source travels with the start (BR7.3, AC3.2.3)', async () => {
    const goal = buildGoal({
      sources: [
        { sourceId: 'g-1-s1', name: 'Curso de KodeKloud' },
        { sourceId: 'g-1-s2', name: 'Libro de Kubernetes' },
      ],
    });
    const { api } = renderHome(fakeApi({ getActiveGoal: vi.fn(async () => goal) }));
    const select = await screen.findByTestId('home-source-select');
    const options = within(select)
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(options).toEqual(['Sin fuente', 'Curso de KodeKloud', 'Libro de Kubernetes']);

    await userEvent.selectOptions(select, 'g-1-s2');
    await userEvent.type(screen.getByTestId('home-today-goal-input'), 'Capítulo 3');
    await userEvent.click(screen.getByTestId('home-start-session-button'));
    expect(api.startSession).toHaveBeenCalledWith('Capítulo 3', 'g-1-s2');
  });

  it('without sources the picker says "Sin fuentes" and the session starts anyway (AC2.6.3)', async () => {
    const { api } = renderHome();
    const select = await screen.findByTestId('home-source-select');
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Sin fuentes']);

    await userEvent.type(screen.getByTestId('home-today-goal-input'), 'Lab');
    await userEvent.click(screen.getByTestId('home-start-session-button'));
    expect(api.startSession).toHaveBeenCalledWith('Lab');
  });

  it('closeMilestones lists the pending milestones unchecked and sends the ones marked (BR8.2, NFR6.2)', async () => {
    const goal = buildGoalWithProgress(4, 1);
    const api = fakeApi({ getActiveGoal: vi.fn(async () => goal) });
    render(<P4Close api={api} session={buildSession()} workSeconds={1500} onClosed={vi.fn()} />);

    const boxes = await screen.findAllByTestId('close-milestone-checkbox');
    expect(boxes).toHaveLength(3);
    expect(boxes.every((box) => !(box as HTMLInputElement).checked)).toBe(true);
    await userEvent.type(screen.getByTestId('close-note-input'), 'Terminé el hito 2');
    await userEvent.click(screen.getByTestId('close-goal-met-yes'));
    await userEvent.click(screen.getByLabelText('Hito 2'));
    await userEvent.click(screen.getByTestId('close-complete-button'));

    expect(api.closeSession).toHaveBeenCalledWith(
      's-1',
      expect.objectContaining({ completedMilestoneIds: ['g-1-m2'] }),
    );
  });

  it('with every milestone completed Inicio proposes "Marcar como terminada" and then invites to a new goal (Q1, BR5.5, AC2.3.2)', async () => {
    const done = buildGoalWithProgress(2, 2);
    const getActiveGoal = vi.fn().mockResolvedValueOnce(done).mockResolvedValueOnce(null);
    const { api, onOpenGoals } = renderHome(fakeApi({ getActiveGoal }));

    expect(await screen.findByTestId('finish-proposal')).toHaveTextContent(
      'Completaste todos los hitos',
    );
    await userEvent.click(screen.getByTestId('home-finish-goal-button'));
    expect(api.finishGoal).toHaveBeenCalledWith('g-1');
    expect(await screen.findByTestId('home-finished-text')).toHaveTextContent(
      'Terminaste Certificación CKA. Activa otra de tu lista de espera o crea una nueva.',
    );
    await userEvent.click(screen.getByTestId('home-activate-interest-button'));
    expect(onOpenGoals).toHaveBeenCalledTimes(1);

    // Not proposed with a pending milestone, nor without milestones (BR5.5).
    for (const goal of [buildGoalWithProgress(3, 2), buildGoalWithProgress(0, 0)]) {
      const { unmount } = render(<FinishProposalSlot goal={goal} onFinish={vi.fn()} />);
      expect(screen.queryByTestId('finish-proposal')).not.toBeInTheDocument();
      unmount();
    }
  });
});
