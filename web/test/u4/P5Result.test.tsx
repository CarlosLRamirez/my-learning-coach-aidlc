// U4 P5 Resultado (W19, BR15.1, BR15.2, NFR5.16, NFR8.14).
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import P5Result from '../../src/screens/P5Result';
import { buildGoalWithProgress, buildProgress, buildSession, fakeApi } from '../helpers';

const closed = buildSession({
  status: 'completed',
  workSecondsAccumulated: 3000,
  closedLocalDay: '2026-11-27',
  closingNote: 'Mañana sigo con Storage',
  goalMet: true,
});

describe('P5Result (U4)', () => {
  it('shows the real time, the goal progress, the plant message and the grid; Volver al inicio has the focus', async () => {
    const onHome = vi.fn();
    const api = fakeApi({
      getActiveGoal: vi.fn(async () => buildGoalWithProgress(4, 2)),
      getProgress: vi.fn(async (today: string) =>
        buildProgress({
          today,
          plant: { level: 3, levelName: 'plantaPequena', lastEvent: 'grew' },
          studied: ['2026-11-26', '2026-11-27'],
        }),
      ),
    });
    render(<P5Result api={api} session={closed} onHome={onHome} />);

    expect(screen.getByTestId('result-time')).toHaveTextContent('Tiempo: 50 min');
    expect(screen.getByTestId('result-home-button')).toHaveFocus();
    expect(await screen.findByTestId('goal-progress')).toHaveTextContent('2 de 4 hitos, 50 %');
    expect(screen.getByTestId('result-plant-message')).toHaveTextContent('Creció');
    expect(await screen.findByTestId('plant-caption')).toHaveTextContent(
      'Planta pequeña, nivel 3 de 5',
    );
    expect(within(screen.getByTestId('study-grid')).getAllByText('✓')).toHaveLength(2);
    expect(api.getProgress).toHaveBeenCalledWith('2026-11-27');
    expect(screen.queryByTestId('result-finish-proposal')).not.toBeInTheDocument();

    await userEvent.click(screen.getByTestId('result-home-button'));
    expect(onHome).toHaveBeenCalledTimes(1);
  });

  it('if the progress cannot be read it keeps the time and offers Reintentar (BR15.1)', async () => {
    const getProgress = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(buildProgress({ plant: { lastEvent: 'kept' } }));
    const api = fakeApi({ getProgress });
    render(<P5Result api={api} session={closed} onHome={vi.fn()} />);

    const error = await screen.findByTestId('result-load-error');
    expect(error).toHaveTextContent('No pude cargar tu avance.');
    expect(screen.getByTestId('result-time')).toHaveTextContent('Tiempo: 50 min');

    await userEvent.click(screen.getByTestId('result-retry-button'));
    expect(await screen.findByTestId('result-plant-message')).toHaveTextContent(
      'Hoy no creció; mañana es otra sesión',
    );
    expect(getProgress).toHaveBeenCalledTimes(2);
  });

  it('with every milestone done it offers "Marcar la meta como terminada" with the operation of U2', async () => {
    const api = fakeApi({
      getActiveGoal: vi.fn(async () => buildGoalWithProgress(3, 3, { name: 'Certificación CKA' })),
      getProgress: vi.fn(async () => buildProgress({ plant: { lastEvent: 'maxed' } })),
    });
    render(<P5Result api={api} session={closed} onHome={vi.fn()} />);

    const proposal = await screen.findByTestId('result-finish-proposal');
    expect(proposal).toHaveTextContent('Completaste todos los hitos');
    expect(proposal).toHaveTextContent('¿Marcar Certificación CKA como terminada?');
    expect(screen.getByTestId('result-plant-message')).toHaveTextContent('Ya está en flor');

    await userEvent.click(screen.getByTestId('result-finish-goal-button'));
    expect(api.finishGoal).toHaveBeenCalledWith('g-1');
    expect(await screen.findByTestId('result-goal-finished')).toHaveTextContent(
      'Terminaste Certificación CKA.',
    );
  });
});
