// U4 plant illustration and the plant slot of P1 (BR13.6, NFR1.24, NFR4.4, NFR5.15, NFR8.14).
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { PlantState } from '../../src/api/types';
import PlantFigure from '../../src/progress/PlantFigure';
import P1Home from '../../src/screens/P1Home';
import { buildProgress, fakeApi } from '../helpers';

const LEVELS: [PlantState['levelName'], string][] = [
  ['semilla', 'Semilla, nivel 1 de 5'],
  ['brote', 'Brote, nivel 2 de 5'],
  ['plantaPequena', 'Planta pequeña, nivel 3 de 5'],
  ['planta', 'Planta, nivel 4 de 5'],
  ['plantaEnFlor', 'Planta en flor, nivel 5 de 5'],
];

describe('PlantFigure (U4)', () => {
  it('draws each of the 5 levels inside a <figure> whose caption says the level (BR13.6, NFR4.4)', () => {
    for (const [index, [levelName, caption]] of LEVELS.entries()) {
      const { unmount } = render(
        <PlantFigure plant={{ level: index + 1, levelName, state: 'alive' }} />,
      );
      const figure = screen.getByRole('figure');
      expect(within(figure).getByTestId('plant-caption')).toHaveTextContent(caption);
      expect(figure).toHaveAccessibleName(caption);
      const svg = screen.getByTestId(`plant-svg-level-${index + 1}`);
      expect(svg).toHaveAttribute('aria-hidden', 'true');
      unmount();
    }
  });

  it('a withered plant shows the withered drawing and "Se marchitó: una sesión hoy la revive"; revived reads as alive', () => {
    const { unmount } = render(
      <PlantFigure plant={{ level: 3, levelName: 'plantaPequena', state: 'withered' }} />,
    );
    expect(screen.getByTestId('plant-svg-withered')).toBeInTheDocument();
    expect(screen.getByTestId('plant-caption')).toHaveTextContent(
      'Se marchitó: una sesión hoy la revive',
    );
    unmount();

    render(
      <PlantFigure
        plant={{ level: 3, levelName: 'plantaPequena', state: 'revived', lastEvent: 'revived' }}
        size="large"
      />,
    );
    expect(screen.getByTestId('plant-caption')).toHaveTextContent('Planta pequeña, nivel 3 de 5');
    expect(screen.getByTestId('plant-svg-level-3')).toHaveAttribute('width', '160');
  });

  it('each of the 6 drawings is hand-written SVG under 2 KB with no external asset (NFR1.24, NFR5.17)', () => {
    const plants: PlantState[] = [
      ...LEVELS.map(([levelName], index) => ({
        level: index + 1,
        levelName,
        state: 'alive' as const,
      })),
      { level: 2, levelName: 'brote', state: 'withered' },
    ];
    for (const plant of plants) {
      const { container, unmount } = render(<PlantFigure plant={plant} />);
      const svg = container.querySelector('svg');
      expect(svg).not.toBeNull();
      const markup = svg?.outerHTML ?? '';
      expect(new TextEncoder().encode(markup).length).toBeLessThan(2048);
      expect(markup).not.toMatch(/href|url\(|<image/);
      unmount();
    }
  });

  it('P1 loads the plant on its own: a skeleton, then "No pude cargar tu planta." with Reintentar (NFR8.14)', async () => {
    const getProgress = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(buildProgress({ plant: { level: 2, levelName: 'brote' } }));
    const api = fakeApi({ getProgress });
    render(<P1Home api={api} onCreateGoal={vi.fn()} onSessionOpened={vi.fn()} />);

    const error = await screen.findByTestId('plant-load-error');
    expect(error).toHaveTextContent('No pude cargar tu planta.');
    // The rest of Inicio is not affected.
    expect(screen.getByTestId('home-goal-card')).toBeInTheDocument();
    expect(getProgress).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));

    await userEvent.click(screen.getByTestId('plant-retry-button'));
    expect(await screen.findByTestId('plant-caption')).toHaveTextContent('Brote, nivel 2 de 5');
    expect(api.getActiveGoal).toHaveBeenCalledTimes(1);
  });
});
