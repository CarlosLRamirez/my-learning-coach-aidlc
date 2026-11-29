// U3 end to end: W13-W17 over the e2e build with the API mocked per C3 (owner, revision and the
// 409s of reliability-design.md). The clock is simulated with page.clock, the connection is cut
// with context.setOffline and two pages of one context are two tabs. Accessibility scans of P3,
// its dialogs and the resume banner find no violations (NFR4.3).
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { E2E_PASSWORD, E2E_USERNAME } from './constants';
import { goalFixture, mockApi, sessionFixture, type MockState } from './mockApi';

async function expectNoA11yViolations(page: Page, screenName: string) {
  const results = await new AxeBuilder({ page }).analyze();
  const summary = results.violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
  expect(summary, `axe violations on ${screenName}`).toEqual([]);
}

async function fillCredentials(page: Page) {
  await page.getByLabel('Usuario').fill(E2E_USERNAME);
  await page.getByLabel('Contraseña').fill(E2E_PASSWORD);
  await page.getByTestId('login-submit-button').click();
}

async function signIn(page: Page) {
  await page.goto('/');
  await fillCredentials(page);
  await expect(page.getByTestId('screen-p1')).toBeVisible();
}

async function startSession(page: Page, options: { frozenClock?: boolean } = {}) {
  await page.getByTestId('home-today-goal-input').fill('Lab de Ingress');
  await page.getByTestId('home-start-session-button').click();
  // A frozen clock also holds React's Suspense timers: move it 100 ms at a time until P3 shows,
  // so the session starts with less than one simulated second gone.
  if (options.frozenClock) {
    await expect
      .poll(async () => {
        await page.clock.runFor(100);
        return page.getByTestId('screen-p3').count();
      })
      .toBe(1);
  }
  await expect(page.getByTestId('screen-p3')).toBeVisible();
}

/**
 * Stops the simulated clock (before the session starts), so every fastForward moves the
 * Pomodoro by exactly that much.
 */
async function freezeClock(page: Page) {
  const nowMs = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(nowMs + 1000);
}

const patches = (state: MockState) =>
  state.calls.filter((call) => call.method === 'PATCH' && call.path.startsWith('/api/sessions/'));

const pendingKeys = (page: Page) =>
  page.evaluate(() =>
    Object.keys(window.localStorage).filter((key) => key.startsWith('mlc.pendingSave.v1.')),
  );

test.describe('U3 sesión completa', () => {
  test('W13: the Pomodoro moves alone from work to break with text and one tone (simulated clock)', async ({
    page,
  }) => {
    await page.clock.install();
    await mockApi(page, { goal: goalFixture() });
    let soundRequests = 0;
    page.on('request', (request) => {
      if (request.url().endsWith('/sounds/phase.ogg')) soundRequests += 1;
    });
    await signIn(page);
    await freezeClock(page);
    await startSession(page, { frozenClock: true });
    await expect(page.getByTestId('session-phase')).toHaveText('Trabajo, ciclo 1 de 4');
    await expect(page.getByTestId('session-remaining')).toHaveText('25:00');

    await page.getByTestId('session-notes-input').click(); // first gesture: the tone loads
    await page.clock.fastForward('25:00');
    await expect(page.getByTestId('session-phase')).toHaveText('Descanso');
    await expect(page.getByTestId('session-remaining')).toHaveText('05:00');
    await page.clock.fastForward('05:00');
    await expect(page.getByTestId('session-phase')).toHaveText('Trabajo, ciclo 2 de 4');
    await expect(page.getByTestId('session-work-time')).toHaveText('Tiempo estudiado: 25 min');
    expect(soundRequests).toBe(1);

    // The generated file is a real sound the browser decodes (scripts/make-phase-sound.mjs).
    const seconds = await page.evaluate(async () => {
      const response = await fetch('/sounds/phase.ogg');
      const context = new AudioContext();
      return (await context.decodeAudioData(await response.arrayBuffer())).duration;
    });
    expect(seconds).toBeCloseTo(0.256, 2);
  });

  test('W13: Pausar stops the clock and 3 paused minutes do not count; the pause is saved', async ({
    page,
  }) => {
    await page.clock.install();
    const state = await mockApi(page, { goal: goalFixture() });
    await signIn(page);
    await freezeClock(page);
    await startSession(page, { frozenClock: true });
    await page.clock.fastForward('10:00');
    await page.getByTestId('session-pause-button').click();
    await expect(page.getByTestId('session-paused')).toHaveText('En pausa');
    await expect(page.getByTestId('session-remaining')).toHaveText('15:00');

    await page.clock.fastForward('03:00');
    await expect(page.getByTestId('session-remaining')).toHaveText('15:00');
    expect(state.active).toMatchObject({ paused: true, pauseReason: 'user' });
    await page.getByTestId('session-pause-button').click();
    await expect(page.getByTestId('session-pause-button')).toHaveText('Pausar');
    await page.clock.fastForward('01:00');
    await expect(page.getByTestId('session-remaining')).toHaveText('14:00');
    await expect(page.getByTestId('session-work-time')).toHaveText('Tiempo estudiado: 11 min');
  });

  test('W14: what is written is saved within 5 s, with the tab and its revision (AC4.2.1)', async ({
    page,
  }) => {
    const state = await mockApi(page, { goal: goalFixture() });
    await signIn(page);
    await startSession(page);
    const started = Date.now();
    await page.getByTestId('session-notes-input').fill('Ingress con TLS');
    await expect(page.getByTestId('session-save-status')).toHaveText('Guardado', { timeout: 5000 });
    expect(Date.now() - started).toBeLessThanOrEqual(5500);

    const [save] = patches(state);
    expect(save?.idempotencyKey).toBeTruthy();
    expect(save?.body).toMatchObject({
      notes: 'Ingress con TLS',
      tabId: expect.any(String),
      baseRevision: 0,
      pomodoroPhase: 'work',
    });
    expect(state.active?.notes).toBe('Ingress con TLS');
    expect(await pendingKeys(page)).toEqual([]);
  });

  test('W14: offline it says so, keeps the text through a reload and saves it when back (AC4.2.2)', async ({
    page,
    context,
  }) => {
    const state = await mockApi(page, { goal: goalFixture() });
    await signIn(page);
    await startSession(page);
    await context.setOffline(true);
    await page.getByTestId('session-notes-input').fill('Escrito sin conexión');
    await expect(page.getByTestId('session-save-status')).toHaveText(
      'Sin conexión, se guardará al volver',
    );
    expect(await pendingKeys(page)).toHaveLength(1);

    await context.setOffline(false);
    await page.reload();
    await fillCredentials(page);
    await page.getByTestId('resume-banner-resume-button').click();
    await expect(page.getByTestId('session-notes-input')).toHaveValue('Escrito sin conexión');
    await expect.poll(() => state.active?.notes).toBe('Escrito sin conexión');
  });

  test('W15: a 401 asks to sign in again without leaving P3 and resends with the same key (US1.2)', async ({
    page,
  }) => {
    const state = await mockApi(page, { goal: goalFixture() });
    await signIn(page);
    await startSession(page);
    state.unauthorizedPatches = 1;
    await page.getByTestId('session-notes-input').fill('Antes de que venza');
    await page.getByTestId('session-notes-input').blur();

    await expect(page.getByTestId('screen-p0')).toBeVisible();
    await fillCredentials(page);
    await expect(page.getByTestId('screen-p3')).toBeVisible();
    await expect(page.getByTestId('session-notes-input')).toHaveValue('Antes de que venza');
    await expect.poll(() => state.active?.notes).toBe('Antes de que venza');
    const keys = patches(state).map((call) => call.idempotencyKey);
    expect(keys.length).toBeGreaterThanOrEqual(2);
    expect(keys[1]).toBe(keys[0]);
  });

  test('W16: Retomar opens the session paused with the last save, in under 3 s (US7.1, NFR5.12)', async ({
    page,
  }) => {
    const resumed = sessionFixture();
    const state = await mockApi(page, { goal: goalFixture(), active: resumed });
    await signIn(page);
    await expect(page.getByTestId('resume-banner')).toContainText('Tienes una sesión a medias');
    await expect(page.getByTestId('resume-banner-resume-button')).toBeFocused();
    await expectNoA11yViolations(page, 'P1 with the resume banner');

    await page.getByTestId('resume-banner-resume-button').click();
    await expect(page.getByTestId('session-paused')).toHaveText('En pausa', { timeout: 3000 });
    await expect(page.getByTestId('session-notes-input')).toHaveValue('Ingress con TLS');
    await expect(page.getByTestId('session-phase')).toHaveText('Trabajo, ciclo 2 de 4');
    await expect(page.getByTestId('session-remaining')).toHaveText('18:42');
    await expect
      .poll(() => patches(state)[0]?.body)
      .toMatchObject({
        takeOver: true,
        paused: true,
        pauseReason: 'resume',
        baseRevision: 3,
      });
    expect(state.active?.ownerTabId).not.toBe(resumed.ownerTabId);
  });

  test('W16: "Cerrarla ahora" opens the close with the saved time and completes like any session (AC7.1.3)', async ({
    page,
  }) => {
    const state = await mockApi(page, { goal: goalFixture(), active: sessionFixture() });
    await signIn(page);
    await page.getByTestId('resume-banner-close-now-button').click();
    await expect(page.getByTestId('close-time')).toHaveText('Tiempo: 31 min');
    await page.getByTestId('close-note-input').fill('Cerrada al día siguiente');
    await page.getByTestId('close-goal-met-yes').check();
    await page.getByTestId('close-complete-button').click();

    // U4 (BR15.1): the close now opens P5 Resultado; "Volver al inicio" leads to Inicio.
    await expect(page.getByTestId('screen-p5')).toBeVisible();
    await page.getByTestId('result-home-button').click();
    await expect(page.getByTestId('home-last-note-text')).toHaveText('“Cerrada al día siguiente”');
    await expect(page.getByTestId('resume-banner')).toHaveCount(0);
    expect(state.closedSessions).toHaveLength(1);
  });

  test('W14/BR11.4: two tabs show the same session; the one that took it writes, the other offers "Usar aquí"', async ({
    page,
    context,
  }) => {
    const state = await mockApi(context, { goal: goalFixture() });
    await signIn(page);
    await startSession(page);
    const owner = state.active?.ownerTabId;

    const second = await context.newPage();
    await signIn(second);
    await second.getByTestId('resume-banner-resume-button').click();
    await expect(second.getByTestId('session-paused')).toBeVisible();
    await expect.poll(() => state.active?.ownerTabId).not.toBe(owner);
    expect(state.calls.filter((call) => call.path === '/api/sessions')).toHaveLength(1);

    await page.getByTestId('session-notes-input').fill('Desde la primera pestaña');
    await page.getByTestId('session-notes-input').blur();
    await expect(
      page.getByRole('dialog', { name: 'Esta sesión sigue en otra pestaña' }),
    ).toBeVisible();
    await expect(page.getByTestId('session-save-status')).not.toHaveText('Guardado');
    await expectNoA11yViolations(page, 'P3 with "Esta sesión sigue en otra pestaña"');

    await page.getByTestId('session-taken-dialog-confirm').click();
    await expect(page.getByTestId('session-taken')).toHaveCount(0);
    await expect.poll(() => state.active?.ownerTabId).toBe(owner);
    // The other tab's save was newer, so this tab's text is kept aside to copy (BR10.5).
    await expect(page.getByTestId('unsaved-text-content')).toHaveValue('Desde la primera pestaña');
  });

  test('W17: discarding asks first, frees the session and leaves "Dónde me quedé" as it was (US5.2)', async ({
    page,
  }) => {
    const state = await mockApi(page, {
      goal: goalFixture(),
      lastNote: { closingNote: 'Mañana sigo con Ingress', closedAt: '2026-11-26T20:00:00.000Z' },
    });
    await signIn(page);
    await startSession(page);
    await page.getByTestId('session-notes-input').fill('Iniciada por error');
    await page.getByTestId('session-discard-button').click();
    await expect(page.getByTestId('session-discard-dialog-message')).toHaveText(
      'No contará como día estudiado.',
    );
    await expectNoA11yViolations(page, 'discard dialog');
    await page.getByTestId('session-discard-dialog-cancel').click();
    await expect(page.getByTestId('session-notes-input')).toHaveValue('Iniciada por error');

    await page.getByTestId('session-discard-button').click();
    await page.getByTestId('session-discard-dialog-confirm').click();
    await expect(page.getByTestId('home-last-note-text')).toHaveText('“Mañana sigo con Ingress”');
    expect(state.active).toBeNull();
    expect(state.discardedSessions).toHaveLength(1);
    expect(state.closedSessions).toHaveLength(0);
    expect(await pendingKeys(page)).toEqual([]);
  });

  test('P3 works with the keyboard only and has no accessibility violations (AC4.1.5, NFR4.3)', async ({
    page,
  }) => {
    const state = await mockApi(page, { goal: goalFixture() });
    await signIn(page);
    await startSession(page);
    await expect(page.getByTestId('session-notes-input')).toBeFocused();
    await page.keyboard.type('Notas con teclado');
    await expectNoA11yViolations(page, 'P3');

    await page.keyboard.press('Shift+Tab');
    await expect(page.getByTestId('session-pause-button')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('session-pause-button')).toHaveText('Reanudar');
    await expect(page.getByTestId('session-pause-button')).toBeFocused();
    await page.keyboard.press('Space');
    await expect(page.getByTestId('session-pause-button')).toHaveText('Pausar');

    await page.keyboard.press('Shift+Tab');
    await expect(page.getByTestId('session-discard-button')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('session-discard-dialog-cancel')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('session-discard-button')).toBeFocused();

    for (let i = 0; i < 10; i += 1) {
      if (
        await page
          .getByTestId('session-finish-button')
          .evaluate((el) => el === document.activeElement)
      )
        break;
      await page.keyboard.press('Tab');
    }
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('close-note-input')).toBeFocused();
    await page.keyboard.type('Mañana sigo');
    await page.getByTestId('close-goal-met-yes').focus();
    await page.keyboard.press('Space');
    await page.getByTestId('close-complete-button').focus();
    await page.keyboard.press('Enter');
    // U4: P5 Resultado opens with the focus on "Volver al inicio".
    await expect(page.getByTestId('result-home-button')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('home-last-note-text')).toHaveText('“Mañana sigo”');
    expect(state.closedSessions[0]?.notes).toBe('Notas con teclado');
  });
});
