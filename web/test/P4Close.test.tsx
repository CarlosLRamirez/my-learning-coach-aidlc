import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import P4Close, { CLOSE_TEXT } from '../src/screens/P4Close';
import type { Session } from '../src/api/types';
import { buildSession, fakeApi } from './helpers';

function renderClose(api = fakeApi()) {
  const onClosed = vi.fn();
  render(<P4Close api={api} session={buildSession()} workSeconds={3000} onClosed={onClosed} />);
  return { api, onClosed };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('P4 Cierre', () => {
  it('shows today goal, the real time, the closing note field and the yes/no question', () => {
    renderClose();
    expect(screen.getByTestId('close-today-goal')).toHaveTextContent(
      'Meta de hoy: Terminar el lab de Ingress',
    );
    expect(screen.getByTestId('close-time')).toHaveTextContent('Tiempo: 50 min');
    expect(screen.getByLabelText('Nota de cierre (obligatoria, mínimo una línea)')).toHaveFocus();
    expect(screen.getByRole('group', { name: '¿Cumpliste la meta de hoy?' })).toBeInTheDocument();
  });

  it('a note with fewer than 3 letters or digits keeps "Completar sesión" disabled with its reason (BR3.5)', async () => {
    renderClose();
    await userEvent.type(screen.getByTestId('close-note-input'), 'ab !!');
    await userEvent.click(screen.getByTestId('close-goal-met-yes'));

    expect(screen.getByTestId('close-complete-button')).toBeDisabled();
    expect(screen.getByTestId('close-complete-button-reason')).toHaveTextContent(
      CLOSE_TEXT.noteRequired,
    );
  });

  it('the yes/no answer is required (BR3.6)', async () => {
    renderClose();
    await userEvent.type(screen.getByTestId('close-note-input'), 'Mañana sigo con Storage');
    expect(screen.getByTestId('close-complete-button-reason')).toHaveTextContent(
      CLOSE_TEXT.answerRequired,
    );

    await userEvent.click(screen.getByTestId('close-goal-met-no'));
    expect(screen.getByTestId('close-complete-button')).toBeEnabled();
  });

  it('sends once, shows "Guardando..." and ignores a second click (AC5.1.5)', async () => {
    let finish: (session: Session) => void = () => undefined;
    const closeSession = vi.fn(() => new Promise<Session>((resolve) => (finish = resolve)));
    const { onClosed } = renderClose(fakeApi({ closeSession }));
    await userEvent.type(screen.getByTestId('close-note-input'), 'Mañana sigo');
    await userEvent.click(screen.getByTestId('close-goal-met-yes'));

    const button = screen.getByTestId('close-complete-button');
    await userEvent.dblClick(button);
    await userEvent.click(button);

    expect(button).toHaveTextContent('Guardando...');
    expect(button).toHaveFocus();
    expect(closeSession).toHaveBeenCalledTimes(1);
    finish(buildSession({ status: 'completed' }));
    await vi.waitFor(() => expect(onClosed).toHaveBeenCalledTimes(1));
  });

  it('sends closedLocalDay as the local day of the computer (BR3.9)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 27, 23, 45, 0)); // 27 Nov, 23:45 local time
    const { api } = renderClose();
    fireEvent.change(screen.getByTestId('close-note-input'), {
      target: { value: 'Terminé el lab' },
    });
    fireEvent.click(screen.getByTestId('close-goal-met-yes'));
    fireEvent.click(screen.getByTestId('close-complete-button'));

    expect(api.closeSession).toHaveBeenCalledWith('s-1', {
      closingNote: 'Terminé el lab',
      goalMet: true,
      closedLocalDay: '2026-11-27',
      completedMilestoneIds: [],
    });
  });
});
