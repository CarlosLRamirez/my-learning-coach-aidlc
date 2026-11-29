import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App, { SIGN_OUT_TEXT } from '../../src/App';
import P1Home from '../../src/screens/P1Home';
import type { AuthAdapter } from '../../src/auth/AuthAdapter';
import type { ApiClient } from '../../src/api/client';
import { RESUME_TEXT } from '../../src/slots';
import { PENDING_PREFIX, type PendingSave } from '../../src/session/sessionSync';
import { buildSession, fakeApi } from '../helpers';

const TAB = '5f0c8a52-1d3b-4e7a-9c21-7b8e6d4f3a10';

function signedInAuth(): AuthAdapter {
  return {
    signIn: vi.fn(async () => undefined),
    restoreSession: vi.fn(async () => true),
    getAccessToken: vi.fn(async () => 'token'),
    signOut: vi.fn(async () => undefined),
    onSessionExpired: () => () => undefined,
  };
}

function storeBuffer(sessionId: string, overrides: Partial<PendingSave> = {}) {
  const pending: PendingSave = {
    sessionId,
    notes: 'Notas del búfer',
    pomodoroPhase: 'work',
    pomodoroCycle: 3,
    phaseRemainingSeconds: 1500,
    workSecondsAccumulated: 3000,
    paused: false,
    tabId: 'a3e9b1c4-6f2d-4b8a-8e57-2c1d0f9e8b76',
    baseRevision: 2,
    clientUpdatedAt: '2026-11-27T15:50:00.000Z',
    pendingAction: 'save',
    ...overrides,
  };
  window.localStorage.setItem(PENDING_PREFIX + sessionId, JSON.stringify(pending));
}

const pendingKeys = () =>
  Object.keys(window.localStorage).filter((key) => key.startsWith(PENDING_PREFIX));

describe('resumeBanner slot of P1 (U3)', () => {
  it('with a session half done shows "Tienes una sesión a medias" first, focuses Retomar and opens it (BR11.1, BR11.2)', async () => {
    const active = buildSession({ todayGoal: 'Lab de Ingress' });
    const onResumeSession = vi.fn();
    render(
      <P1Home
        api={fakeApi({ getActiveSession: vi.fn(async () => active) })}
        tabId={TAB}
        onCreateGoal={vi.fn()}
        onSessionOpened={vi.fn()}
        onResumeSession={onResumeSession}
      />,
    );
    const banner = await screen.findByTestId('resume-banner');
    expect(within(banner).getByRole('heading')).toHaveTextContent(RESUME_TEXT.title);
    expect(screen.getByTestId('screen-p1').firstElementChild?.nextElementSibling).toBe(banner);
    const resume = screen.getByTestId('resume-banner-resume-button');
    // The banner moves focus in an effect that runs after the element is shown, so wait for it.
    await waitFor(() => expect(resume).toHaveFocus());
    await userEvent.click(resume);
    expect(onResumeSession).toHaveBeenCalledWith(active);
  });

  it('"Cerrarla ahora" opens P4 with the buffer, and Completar first sends it as a take-over (BR11.3)', async () => {
    storeBuffer('s-1');
    const calls: string[] = [];
    const api = fakeApi({
      getActiveSession: vi.fn(async () => buildSession({ revision: 2 })),
      autosave: vi.fn(async (_id, input) => {
        calls.push(`autosave:${input.takeOver ? 'takeOver' : 'save'}:${input.notes}`);
        return buildSession({ notes: input.notes, revision: 3 });
      }),
      closeSession: vi.fn(async () => {
        calls.push('close');
        return buildSession({ status: 'completed' });
      }),
    });
    render(<App auth={signedInAuth()} api={api as ApiClient} />);

    await userEvent.click(await screen.findByTestId('resume-banner-close-now-button'));
    expect(await screen.findByTestId('close-time')).toHaveTextContent('Tiempo: 50 min');
    await userEvent.type(screen.getByTestId('close-note-input'), 'Cerré lo de ayer');
    await userEvent.click(screen.getByTestId('close-goal-met-yes'));
    await userEvent.click(screen.getByTestId('close-complete-button'));

    await vi.waitFor(() => expect(calls).toEqual(['autosave:takeOver:Notas del búfer', 'close']));
    // U4 (BR15.1): "Completar sesión" now opens P5 Resultado instead of Inicio.
    expect(await screen.findByTestId('screen-p5')).toBeInTheDocument();
    expect(pendingKeys()).toEqual([]);
  });

  it('a buffer of a session that is no longer active becomes "Texto no guardado de una sesión anterior" (NFR1.18)', async () => {
    storeBuffer('old-session', { notes: 'Lo que no llegó a guardarse' });
    render(<P1Home api={fakeApi()} tabId={TAB} onCreateGoal={vi.fn()} onSessionOpened={vi.fn()} />);

    const notice = await screen.findByTestId('unsaved-text');
    expect(notice).toHaveTextContent('Texto no guardado de una sesión anterior');
    expect(screen.getByTestId('unsaved-text-content')).toHaveValue('Lo que no llegó a guardarse');
    expect(screen.queryByTestId('resume-banner')).toBeNull();
    expect(pendingKeys()).toEqual([]);
    await userEvent.click(screen.getByTestId('unsaved-text-discard-button'));
    expect(screen.queryByTestId('unsaved-text')).toBeNull();
  });

  it('"Salir" with changes that cannot be sent asks first; only "Salir igual" drops the buffer (NFR1.18)', async () => {
    storeBuffer('s-1');
    const auth = signedInAuth();
    const api = fakeApi({ getActiveSession: vi.fn(async () => buildSession()) });
    render(<App auth={auth} api={api as ApiClient} />);
    await screen.findByTestId('resume-banner');

    await userEvent.click(screen.getByTestId('app-sign-out-button'));
    expect(await screen.findByTestId('sign-out-dialog-message')).toHaveTextContent(
      SIGN_OUT_TEXT.message,
    );
    await userEvent.click(screen.getByTestId('sign-out-dialog-cancel'));
    expect(pendingKeys()).toHaveLength(1);
    expect(auth.signOut).not.toHaveBeenCalled();

    await userEvent.click(screen.getByTestId('app-sign-out-button'));
    await userEvent.click(await screen.findByTestId('sign-out-dialog-confirm'));
    await vi.waitFor(() => expect(auth.signOut).toHaveBeenCalledTimes(1));
    expect(pendingKeys()).toEqual([]);
    expect(await screen.findByTestId('screen-p0')).toBeInTheDocument();
  });
});
