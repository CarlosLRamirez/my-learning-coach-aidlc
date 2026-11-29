import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import P3Session from '../src/screens/P3Session';
import P1Home, { HOME_TEXT } from '../src/screens/P1Home';
import { ApiError, SAVE_FAILED_MESSAGE } from '../src/api/client';
import { buildSession, fakeApi } from './helpers';

const TAB = '5f0c8a52-1d3b-4e7a-9c21-7b8e6d4f3a10';

// Since U3 this tab owns the session it opens (no take-over) and the sound is a no-op.
function renderSession(api = fakeApi(), session = buildSession({ ownerTabId: TAB })) {
  let nowMs = 1_000;
  const onFinished = vi.fn();
  render(
    <P3Session
      api={api}
      session={session}
      tabId={TAB}
      storage={null}
      sound={{ prime: async () => undefined, play: () => undefined }}
      now={() => nowMs}
      onFinished={onFinished}
    />,
  );
  return { api, onFinished, advance: (ms: number) => (nowMs += ms) };
}

describe('P3 Sesión activa (U1)', () => {
  it('"Iniciar sesión de estudio" stays disabled with its reason while today goal is blank (BR3.1)', async () => {
    render(<P1Home api={fakeApi()} onCreateGoal={vi.fn()} onSessionOpened={vi.fn()} />);
    const button = await screen.findByTestId('home-start-session-button');

    expect(button).toBeDisabled();
    expect(screen.getByTestId('home-start-session-button-reason')).toHaveTextContent(
      HOME_TEXT.todayGoalRequired,
    );
    expect(button).toHaveAccessibleDescription(HOME_TEXT.todayGoalRequired);
    await userEvent.type(screen.getByTestId('home-today-goal-input'), '   ');
    expect(button).toBeDisabled();
    await userEvent.type(screen.getByTestId('home-today-goal-input'), 'Lab');
    expect(button).toBeEnabled();
  });

  it('shows today goal and "Sin fuente" when the session has no source (BR3.2)', () => {
    renderSession();
    expect(screen.getByTestId('session-today-goal')).toHaveTextContent(
      'Meta de hoy: Terminar el lab de Ingress',
    );
    expect(screen.getByTestId('session-source')).toHaveTextContent('Fuente: Sin fuente');
  });

  // U3 replaces BR3.8 by the autosave of BR10.1: the notes and the work time of a full work
  // phase reach the server (a lost focus sends at once instead of waiting the 4 s).
  it('saves the notes with the elapsed work time when the area loses focus (BR10.1, BR9.5)', async () => {
    const { api, advance } = renderSession();
    await userEvent.type(screen.getByTestId('session-notes-input'), 'Ingress con TLS');
    advance(25 * 60 * 1000);
    await vi.waitFor(() =>
      expect(screen.getByTestId('session-phase')).toHaveTextContent('Descanso'),
    );
    await userEvent.tab();

    await vi.waitFor(() =>
      expect(api.autosave).toHaveBeenLastCalledWith(
        's-1',
        expect.objectContaining({ notes: 'Ingress con TLS', workSecondsAccumulated: 1500 }),
        expect.any(String),
      ),
    );
    expect(await screen.findByTestId('session-save-status')).toHaveTextContent('Guardado');
  });

  // U3: "Terminar sesión" now opens P4 at once (NFR6.3), so the failure is checked on the notes.
  it('after the retries fail shows "No se pudo guardar" with Reintentar and keeps the notes', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failure = new ApiError(500, 'SERVER', SAVE_FAILED_MESSAGE);
    const autosave = vi
      .fn()
      .mockRejectedValueOnce(failure)
      .mockRejectedValueOnce(failure)
      .mockResolvedValueOnce(buildSession({ notes: 'Mis notas', revision: 1 }));
    const { onFinished } = renderSession(fakeApi({ autosave }));
    await userEvent.type(screen.getByTestId('session-notes-input'), 'Mis notas');
    await userEvent.tab();

    expect(await screen.findByTestId('session-save-status')).toHaveTextContent(SAVE_FAILED_MESSAGE);
    expect(onFinished).not.toHaveBeenCalled();
    expect(screen.getByTestId('session-notes-input')).toHaveValue('Mis notas');

    await userEvent.click(screen.getByTestId('session-retry-save-button'));
    await vi.waitFor(() => expect(autosave).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('session-save-status')).toHaveTextContent(SAVE_FAILED_MESSAGE);
    await userEvent.click(screen.getByTestId('session-retry-save-button'));
    await vi.waitFor(() =>
      expect(screen.getByTestId('session-save-status')).toHaveTextContent('Guardado'),
    );
    // NFR2.16: the retries of one save reuse its Idempotency-Key.
    const keys = autosave.mock.calls.map((call) => call[2]);
    expect(new Set(keys).size).toBe(1);
  });
});
