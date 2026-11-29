import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import P3Session, { SESSION_TEXT } from '../../src/screens/P3Session';
import { ApiError, type ApiClient } from '../../src/api/client';
import type { AutosaveInput, Session } from '../../src/api/types';
import { PHASE_SOUND_URL, createPhaseSound } from '../../src/session/phaseSound';
import { buildSession, fakeApi } from '../helpers';

const TAB = '5f0c8a52-1d3b-4e7a-9c21-7b8e6d4f3a10';
const MIN = 60 * 1000;

function renderP3(options: { api?: ApiClient; session?: Session; resume?: boolean } = {}) {
  let nowMs = 1_000;
  const api = options.api ?? fakeApi();
  const sound = { prime: vi.fn(async () => undefined), play: vi.fn() };
  const handlers = { onFinished: vi.fn(), onDiscarded: vi.fn(), onGone: vi.fn() };
  render(
    <P3Session
      api={api}
      session={
        options.session ??
        buildSession({ ownerTabId: TAB, sourceName: 'Curso de KodeKloud', sourceId: 'g-1-s1' })
      }
      tabId={TAB}
      storage={null}
      sound={sound}
      now={() => nowMs}
      {...(options.resume ? { resume: true } : {})}
      {...handlers}
    />,
  );
  return { api, sound, ...handlers, advance: (ms: number) => (nowMs += ms) };
}

const lastAutosave = (api: ApiClient) =>
  (vi.mocked(api.autosave).mock.calls.at(-1)?.[1] ?? null) as AutosaveInput | null;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('P3 Sesión activa (U3)', () => {
  it('shows "Trabajo, ciclo 1 de 4" at 25:00, the source name and Pausar, with the notes focused (AC4.1.1, BR11.5)', () => {
    renderP3();
    expect(screen.getByTestId('session-phase')).toHaveTextContent('Trabajo, ciclo 1 de 4');
    expect(screen.getByTestId('session-phase')).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByRole('timer', { name: 'Tiempo restante de la fase' })).toHaveTextContent(
      '25:00',
    );
    expect(screen.getByTestId('session-source')).toHaveTextContent('Fuente: Curso de KodeKloud');
    expect(screen.getByTestId('session-pause-button')).toHaveTextContent('Pausar');
    expect(screen.getByTestId('session-notes-input')).toHaveFocus();
  });

  it('after 25 minutes announces "Descanso" in text, plays the tone once and saves the new phase (BR9.2, BR9.3)', async () => {
    const { advance, sound, api } = renderP3();
    advance(25 * MIN);
    await vi.waitFor(() =>
      expect(screen.getByTestId('session-phase')).toHaveTextContent('Descanso'),
    );
    expect(screen.getByTestId('session-announcement')).toHaveTextContent('Descanso');
    expect(screen.getByTestId('session-remaining')).toHaveTextContent('05:00');
    expect(sound.play).toHaveBeenCalledTimes(1);
    await userEvent.tab(); // the notes lose focus: what is pending goes out now
    await vi.waitFor(() =>
      expect(lastAutosave(api)).toMatchObject({
        pomodoroPhase: 'break',
        workSecondsAccumulated: 1500,
      }),
    );
  });

  it('Pausar keeps the focus, stops the time and 3 paused minutes do not count (AC4.1.4)', async () => {
    const { advance, api } = renderP3();
    advance(10 * MIN);
    const button = screen.getByTestId('session-pause-button');
    await userEvent.click(button);
    expect(button).toHaveTextContent('Reanudar');
    expect(button).toHaveFocus();
    expect(screen.getByTestId('session-paused')).toHaveTextContent('En pausa');
    advance(3 * MIN);
    await userEvent.click(button);
    advance(MIN);
    await vi.waitFor(() =>
      expect(screen.getByTestId('session-remaining')).toHaveTextContent('14:00'),
    );
    expect(screen.getByTestId('session-work-time')).toHaveTextContent('Tiempo estudiado: 11 min');
    await userEvent.click(screen.getByTestId('session-notes-input'));
    await userEvent.tab();
    await vi.waitFor(() => expect(lastAutosave(api)).toMatchObject({ paused: false }));
  });

  it('Retomar opens paused with the last save and takes the session over in the background (BR11.2, BR10.5)', async () => {
    const session = buildSession({
      ownerTabId: 'a3e9b1c4-6f2d-4b8a-8e57-2c1d0f9e8b76',
      notes: 'Lo de ayer',
      pomodoroPhase: 'work',
      pomodoroCycle: 2,
      phaseRemainingSeconds: 1122,
      workSecondsAccumulated: 1878,
      revision: 6,
    });
    const { api, advance } = renderP3({ session, resume: true });
    expect(screen.getByTestId('session-notes-input')).toHaveValue('Lo de ayer');
    expect(screen.getByTestId('session-paused')).toBeInTheDocument();
    expect(screen.getByTestId('session-phase')).toHaveTextContent('Trabajo, ciclo 2 de 4');
    advance(30 * MIN);
    await vi.waitFor(() =>
      expect(lastAutosave(api)).toMatchObject({
        takeOver: true,
        tabId: TAB,
        baseRevision: 6,
        paused: true,
        pauseReason: 'resume',
        phaseRemainingSeconds: 1122,
        workSecondsAccumulated: 1878,
      }),
    );
    expect(screen.getByTestId('session-remaining')).toHaveTextContent('18:42');
  });

  it('"Descartar sesión" asks first; Cancelar keeps everything, Confirmar discards; offline it stays with the notice (BR12.1, BR12.2)', async () => {
    const discardSession = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(0, 'NETWORK', 'No se pudo guardar'))
      .mockResolvedValueOnce(buildSession({ status: 'discarded' }));
    const { onDiscarded } = renderP3({ api: fakeApi({ discardSession }) });
    await userEvent.type(screen.getByTestId('session-notes-input'), 'Iniciada por error');

    await userEvent.click(screen.getByTestId('session-discard-button'));
    expect(
      screen.getByRole('dialog', { name: SESSION_TEXT.discardTitle }),
    ).toHaveAccessibleDescription('No contará como día estudiado.');
    await userEvent.click(screen.getByTestId('session-discard-dialog-cancel'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('session-notes-input')).toHaveValue('Iniciada por error');

    await userEvent.click(screen.getByTestId('session-discard-button'));
    await userEvent.click(screen.getByTestId('session-discard-dialog-confirm'));
    expect(await screen.findByTestId('session-message')).toHaveTextContent(
      SESSION_TEXT.discardOffline,
    );
    expect(onDiscarded).not.toHaveBeenCalled();

    await userEvent.click(screen.getByTestId('session-discard-button'));
    await userEvent.click(screen.getByTestId('session-discard-dialog-confirm'));
    await vi.waitFor(() => expect(onDiscarded).toHaveBeenCalledTimes(1));
  });

  it('SESSION_TAKEN stops the clock with "Esta sesión sigue en otra pestaña"; "Usar aquí" takes it back (BR10.4)', async () => {
    const autosave = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError(409, 'SESSION_TAKEN', 'Esta sesión sigue en otra pestaña.', undefined, {
          session: buildSession({ ownerTabId: 'other', revision: 3 }),
        }),
      )
      .mockImplementation(async (_id: string, input: AutosaveInput) =>
        buildSession({ notes: input.notes, revision: 4, ownerTabId: TAB }),
      );
    const { advance } = renderP3({ api: fakeApi({ autosave }) });
    await userEvent.type(screen.getByTestId('session-notes-input'), 'De esta pestaña');
    await userEvent.tab();

    expect(await screen.findByRole('dialog', { name: SESSION_TEXT.taken })).toBeInTheDocument();
    expect(screen.getByTestId('session-taken')).toHaveTextContent(SESSION_TEXT.taken);
    expect(screen.getByTestId('session-save-status')).not.toHaveTextContent('Guardado');
    const frozen = screen.getByTestId('session-remaining').textContent;
    advance(5 * MIN);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(screen.getByTestId('session-remaining').textContent).toBe(frozen);

    await userEvent.click(screen.getByTestId('session-taken-dialog-confirm'));
    await vi.waitFor(() => expect(screen.queryByTestId('session-taken')).toBeNull());
    expect(autosave.mock.calls.at(-1)?.[1]).toMatchObject({
      takeOver: true,
      notes: 'De esta pestaña',
    });
  });

  it('after the long break asks "¿Sigues ahí?": Sigo aquí runs work 1 of 4; Terminar sesión opens P4 at once (BR9.6, NFR6.3)', async () => {
    const session = buildSession({
      ownerTabId: TAB,
      pomodoroPhase: 'longBreak',
      pomodoroCycle: 4,
      phaseRemainingSeconds: 60,
      workSecondsAccumulated: 6000,
    });
    const { advance, onFinished } = renderP3({ session });
    advance(MIN);
    const dialog = await screen.findByRole('dialog', { name: SESSION_TEXT.idleTitle });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByTestId('session-phase')).toHaveTextContent('Trabajo, ciclo 1 de 4');
    await userEvent.click(screen.getByTestId('session-idle-dialog-confirm'));
    expect(screen.queryByTestId('session-paused')).toBeNull();

    advance(10 * MIN);
    await vi.waitFor(() =>
      expect(screen.getByTestId('session-remaining')).toHaveTextContent('15:00'),
    );
    await userEvent.click(screen.getByTestId('session-finish-button'));
    expect(onFinished).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: 's-1', workSecondsAccumulated: 6600 }),
      6600,
      expect.objectContaining({ flush: expect.any(Function) }),
    );
  });

  it('the tone is fetched once from the same origin and played with (simulated) Web Audio; if it fails, nothing breaks (BR9.3, NFR1.21)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const start = vi.fn();
    const context = {
      state: 'suspended' as AudioContextState,
      resume: vi.fn(async () => undefined),
      destination: {} as AudioDestinationNode,
      decodeAudioData: vi.fn(async () => ({ duration: 0.256 }) as AudioBuffer),
      createBufferSource: vi.fn(
        () => ({ buffer: null, connect: vi.fn(), start }) as unknown as AudioBufferSourceNode,
      ),
    };
    const fetchFn = vi.fn(async () => new Response(new Uint8Array([1, 2, 3])));
    const sound = createPhaseSound({ fetchFn, createContext: () => context });

    sound.play(); // before the first gesture there is nothing to play, and no error
    await Promise.all([sound.prime(), sound.prime()]);
    sound.play();

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn).toHaveBeenCalledWith(PHASE_SOUND_URL);
    expect(context.resume).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledTimes(1);

    const broken = createPhaseSound({
      fetchFn: vi.fn(async () => new Response(null, { status: 404 })),
      createContext: () => context,
    });
    await broken.prime();
    expect(() => broken.play()).not.toThrow();
    expect(start).toHaveBeenCalledTimes(1);
  });
});
