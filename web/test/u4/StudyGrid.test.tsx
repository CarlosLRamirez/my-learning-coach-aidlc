// U4 study grid (W21, BR14.1, BR14.4, Q2 A).
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StudyGrid } from '../../src/progress/StudyGrid';
import { buildProgress } from '../helpers';

const cell = (date: string) =>
  screen.getAllByTestId('study-grid-day').find((element) => element.dataset.date === date)!;

describe('StudyGrid (U4)', () => {
  it('is a table of 3 rows from Monday to Sunday with the weekday headers (BR14.1)', () => {
    render(<StudyGrid days={buildProgress({ today: '2026-11-27' }).days} />);
    const table = screen.getByRole('table');
    const headers = within(table).getAllByRole('columnheader');
    expect(headers.map((header) => header.textContent)).toEqual([
      'LLunes',
      'MMartes',
      'XMiércoles',
      'JJueves',
      'VViernes',
      'SSábado',
      'DDomingo',
    ]);
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(3);
    rows.forEach((row) => expect(within(row).getAllByRole('cell')).toHaveLength(7));
    expect(rows[0]?.querySelector('td')?.dataset.date).toBe('2026-11-09');
  });

  it('a studied day carries ✓ and says its date and "estudiado"; others say "no estudiado" (BR14.4)', () => {
    render(
      <StudyGrid days={buildProgress({ today: '2026-11-27', studied: ['2026-11-24'] }).days} />,
    );
    const studied = cell('2026-11-24');
    expect(studied).toHaveTextContent('✓');
    expect(studied).toHaveTextContent('Martes 24 de noviembre, estudiado');
    expect(cell('2026-11-23')).toHaveTextContent('Lunes 23 de noviembre, no estudiado');
    expect(cell('2026-11-23')).not.toHaveTextContent('✓');
    expect(screen.queryByTestId('study-grid-empty')).not.toBeInTheDocument();
  });

  it('today reads "Hoy" and the days still to come are empty', () => {
    render(
      <StudyGrid days={buildProgress({ today: '2026-11-27', studied: ['2026-11-27'] }).days} />,
    );
    expect(cell('2026-11-27')).toHaveTextContent('Hoy');
    expect(screen.getAllByText('Hoy')).toHaveLength(1);
    const future = cell('2026-11-29');
    expect(future.dataset.future).toBe('true');
    expect(future.querySelector('.study-day-mark')?.textContent).toBe('');
    expect(future).toHaveTextContent('Domingo 29 de noviembre, no estudiado');
  });

  it('without studied days it says "Aún no hay días estudiados"', () => {
    render(<StudyGrid days={buildProgress({ today: '2026-11-27' }).days} />);
    expect(screen.getByTestId('study-grid-empty')).toHaveTextContent('Aún no hay días estudiados');
    expect(
      screen.getByRole('heading', { name: 'Días estudiados - últimas 3 semanas' }),
    ).toBeVisible();
  });
});
