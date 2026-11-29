// U4 milestones of a finished goal in P2 (W22, BR15.3, Q3 B, NFR8.14).
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FinishedSection } from '../../src/screens/P2GoalsSections';
import { buildGoal, fakeApi } from '../helpers';

const finished = [
  { goalId: 'g-aws', name: 'Certificación AWS', finishedAt: '2026-11-20T15:00:00.000Z' },
];

const finishedGoal = buildGoal({
  goalId: 'g-aws',
  name: 'Certificación AWS',
  status: 'finished',
  milestones: [
    { milestoneId: 'g-aws-m1', title: 'Lab de IAM', completed: true },
    { milestoneId: 'g-aws-m2', title: 'Simulacro', completed: true },
  ],
  progress: { completed: 2, total: 2, percent: 100 },
  finishedAt: '2026-11-20T15:00:00.000Z',
});

describe('Metas terminadas (U4)', () => {
  it('opening a finished goal reads it by id and lists its milestones with their state, read-only', async () => {
    const api = fakeApi({ getGoal: vi.fn(async () => finishedGoal) });
    render(<FinishedSection api={api} goals={finished} />);
    expect(api.getGoal).not.toHaveBeenCalled();

    await userEvent.click(screen.getByTestId('goals-finished-open-button'));
    const milestones = await screen.findAllByTestId('goals-finished-milestone');
    expect(api.getGoal).toHaveBeenCalledWith('g-aws');
    expect(milestones.map((item) => item.textContent)).toEqual([
      '✓ Lab de IAM, completado',
      '✓ Simulacro, completado',
    ]);
    const item = screen.getByTestId('goals-finished-item');
    expect(within(item).queryByRole('button')).not.toBeInTheDocument();
    expect(within(item).queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('if the milestones cannot be read it says "No pude cargar los hitos." and Reintentar reads again', async () => {
    const getGoal = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(finishedGoal);
    render(<FinishedSection api={fakeApi({ getGoal })} goals={finished} />);

    await userEvent.click(screen.getByTestId('goals-finished-open-button'));
    const error = await screen.findByTestId('goals-finished-milestones-error');
    expect(error).toHaveTextContent('No pude cargar los hitos.');

    await userEvent.click(screen.getByTestId('goals-finished-retry-button'));
    expect(await screen.findAllByTestId('goals-finished-milestone')).toHaveLength(2);
    expect(getGoal).toHaveBeenCalledTimes(2);
  });
});
