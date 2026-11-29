import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import P1Home, { HOME_TEXT } from '../src/screens/P1Home';
import { ApiError, LOAD_FAILED_MESSAGE } from '../src/api/client';
import { buildGoal, buildSession, fakeApi } from './helpers';

function renderHome(api = fakeApi()) {
  const onCreateGoal = vi.fn();
  const onSessionOpened = vi.fn();
  render(<P1Home api={api} onCreateGoal={onCreateGoal} onSessionOpened={onSessionOpened} />);
  return { api, onCreateGoal, onSessionOpened };
}

describe('P1 Inicio', () => {
  it('first time: invites to create the macro goal (BR2.2)', async () => {
    const { onCreateGoal } = renderHome(fakeApi({ getActiveGoal: vi.fn(async () => null) }));

    expect(await screen.findByText(HOME_TEXT.noGoal)).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('home-create-goal-button'));
    expect(onCreateGoal).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('home-today-goal-input')).not.toBeInTheDocument();
  });

  it('with a goal and a closing note: shows name, deadline, "0 de N hitos, 0 %" and where I left off', async () => {
    const api = fakeApi({
      getActiveGoal: vi.fn(async () => buildGoal()),
      getLastClosingNote: vi.fn(async () => ({
        closingNote: 'Mañana sigo con Ingress',
        closedAt: '2026-11-26T20:00:00.000Z',
      })),
    });
    renderHome(api);

    expect(await screen.findByTestId('home-goal-name')).toHaveTextContent('Certificación CKA');
    expect(screen.getByTestId('home-goal-deadline')).toHaveTextContent('Fecha límite: 31/03/2027');
    expect(screen.getByTestId('goal-progress')).toHaveTextContent('0 de 4 hitos, 0 %');
    expect(screen.getByTestId('home-last-note-text')).toHaveTextContent(
      '“Mañana sigo con Ingress”',
    );
    expect(api.getActiveGoal).toHaveBeenCalledTimes(1);
    expect(api.getLastClosingNote).toHaveBeenCalledTimes(1);
  });

  it('without sessions: shows the empty note and starts a session with today goal', async () => {
    const session = buildSession({ todayGoal: 'Lab de Ingress' });
    const { api, onSessionOpened } = renderHome(
      fakeApi({ startSession: vi.fn(async () => session) }),
    );

    expect(await screen.findByText(HOME_TEXT.noSessions)).toBeInTheDocument();
    await userEvent.type(screen.getByTestId('home-today-goal-input'), '  Lab de Ingress ');
    await userEvent.click(screen.getByTestId('home-start-session-button'));

    expect(api.startSession).toHaveBeenCalledWith('Lab de Ingress');
    expect(onSessionOpened).toHaveBeenCalledWith(session);
  });

  it('a load error shows "No pude cargar tus datos." with Reintentar, and retrying loads', async () => {
    const getActiveGoal = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(500, 'SERVER', LOAD_FAILED_MESSAGE))
      .mockResolvedValueOnce(buildGoal());
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderHome(fakeApi({ getActiveGoal }));

    expect(await screen.findByText(LOAD_FAILED_MESSAGE)).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('home-retry-button'));
    expect(await screen.findByTestId('home-goal-name')).toBeInTheDocument();
    expect(getActiveGoal).toHaveBeenCalledTimes(2);
  });

  it('shows card skeletons while loading, never a blank screen', () => {
    const never = () => new Promise<never>(() => undefined);
    renderHome(fakeApi({ getActiveGoal: vi.fn(never), getLastClosingNote: vi.fn(never) }));
    expect(screen.getByTestId('home-skeletons')).toBeInTheDocument();
    expect(screen.getByTestId('screen-p1')).toHaveAttribute('aria-busy', 'true');
  });
});
