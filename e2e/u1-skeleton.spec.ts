// U1 walking skeleton end to end: W1-W6 over the e2e build with the API mocked per C1-C3.
// Every screen passes an automatic accessibility scan with no violations (NFR4.1).
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { E2E_PASSWORD, E2E_USERNAME } from './constants';
import { goalFixture, mockApi, type MockState } from './mockApi';

async function expectNoA11yViolations(page: Page, screenName: string) {
  const results = await new AxeBuilder({ page }).analyze();
  const summary = results.violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
  expect(summary, `axe violations on ${screenName}`).toEqual([]);
}

async function signIn(page: Page) {
  await page.goto('/');
  await page.getByLabel('Usuario').fill(E2E_USERNAME);
  await page.getByLabel('Contraseña').fill(E2E_PASSWORD);
  await page.getByTestId('login-submit-button').click();
  await expect(page.getByTestId('screen-p1')).toBeVisible();
}

async function tabTo(page: Page, testId: string, maxTabs = 15) {
  const target = page.getByTestId(testId);
  for (let i = 0; i < maxTabs; i += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

const closeCalls = (state: MockState) =>
  state.calls.filter((call) => call.method === 'POST' && call.path.endsWith('/close'));

test.describe('U1 walking skeleton', () => {
  test('W1: signing in with the right credentials opens Inicio', async ({ page }) => {
    await mockApi(page);
    await page.goto('/');
    await expect(page.getByTestId('screen-p0')).toBeVisible();
    await expect(page.getByTestId('home-goal-card')).toHaveCount(0);
    await expectNoA11yViolations(page, 'P0');

    await page.getByLabel('Usuario').fill(E2E_USERNAME);
    await page.getByLabel('Contraseña').fill(E2E_PASSWORD);
    await page.getByTestId('login-submit-button').click();
    await expect(page.getByTestId('login-submit-button')).toHaveText('Entrando...');
    await expect(page.getByTestId('screen-p1')).toBeVisible();
  });

  test('W1: wrong credentials show the generic message and stay on P0', async ({ page }) => {
    const state = await mockApi(page);
    await page.goto('/');
    await page.getByLabel('Usuario').fill(E2E_USERNAME);
    await page.getByLabel('Contraseña').fill('incorrecta');
    await page.getByTestId('login-submit-button').click();

    await expect(page.getByTestId('login-error')).toHaveText('Usuario o contraseña incorrectos');
    await expect(page.getByTestId('screen-p0')).toBeVisible();
    expect(state.calls).toHaveLength(0);
    await expectNoA11yViolations(page, 'P0 with error');
  });

  test('W2: first time, create the macro goal and return to Inicio', async ({ page }) => {
    await mockApi(page);
    await signIn(page);
    await expect(
      page.getByText('Aún no tienes una meta macro. Crea la primera para empezar.'),
    ).toBeVisible();
    await expectNoA11yViolations(page, 'P1 without goal');
    await page.getByTestId('home-create-goal-button').click();

    await page.getByTestId('goal-name-input').fill('Certificación CKA');
    await page.getByTestId('goal-save-button').click();
    await expect(page.getByTestId('goal-deadline-error')).toBeVisible();
    await expect(page.getByTestId('goal-name-input')).toHaveValue('Certificación CKA');
    await expectNoA11yViolations(page, 'P2 with errors');

    await page.getByTestId('goal-done-input').fill('Aprobar el examen');
    await page.getByTestId('goal-deadline-input').fill('2027-03-31');
    await page.getByTestId('goal-milestone-input').first().fill('Lab de Services');
    await page.getByTestId('goal-add-milestone-button').click();
    await page.getByTestId('goal-milestone-input').nth(1).fill('Lab de Ingress');
    await page.getByTestId('goal-save-button').click();

    await expect(page.getByTestId('home-goal-name')).toHaveText('Certificación CKA');
    await expect(page.getByTestId('goal-progress')).toContainText('0 de 2 hitos, 0 %');
  });

  test('W3: Inicio shows the goal, its deadline, progress and where I left off', async ({
    page,
  }) => {
    await mockApi(page, {
      goal: goalFixture(),
      lastNote: { closingNote: 'Mañana sigo con Ingress', closedAt: '2026-11-26T20:00:00.000Z' },
    });
    await signIn(page);

    await expect(page.getByTestId('home-goal-name')).toHaveText('Certificación CKA');
    await expect(page.getByTestId('home-goal-deadline')).toHaveText('Fecha límite: 31/03/2027');
    await expect(page.getByTestId('goal-progress')).toContainText('0 de 4 hitos, 0 %');
    await expect(page.getByTestId('home-last-note-text')).toHaveText('“Mañana sigo con Ingress”');
    await expect(page.getByTestId('home-start-session-button-reason')).toHaveText(
      'Escribe la meta de hoy para empezar',
    );
    await expectNoA11yViolations(page, 'P1 with goal');
  });

  test('W4: starting a session opens it with "Sin fuente"', async ({ page }) => {
    const state = await mockApi(page, { goal: goalFixture() });
    await signIn(page);
    await page.getByTestId('home-today-goal-input').fill('Terminar el lab de Ingress');
    await page.getByTestId('home-start-session-button').click();

    await expect(page.getByTestId('session-today-goal')).toHaveText(
      'Meta de hoy: Terminar el lab de Ingress',
    );
    await expect(page.getByTestId('session-source')).toHaveText('Fuente: Sin fuente');
    // U3 (NFR2.15): the tab that starts the session is sent along and owns it.
    expect(state.calls.find((call) => call.path === '/api/sessions')?.body).toEqual({
      todayGoal: 'Terminar el lab de Ingress',
      sourceId: null,
      tabId: expect.any(String),
    });
    await expectNoA11yViolations(page, 'P3');
  });

  test('W5: notes are saved on blur; when saving keeps failing, "No se pudo guardar" offers Reintentar', async ({
    page,
  }) => {
    test.slow(); // the client waits 1 s, 2 s and 4 s between retries
    const state = await mockApi(page, { goal: goalFixture() });
    await signIn(page);
    await page.getByTestId('home-today-goal-input').fill('Estudiar Ingress');
    await page.getByTestId('home-start-session-button').click();

    await page.getByTestId('session-notes-input').fill('Ingress con TLS');
    await page.getByTestId('session-notes-input').blur();
    await expect(page.getByTestId('session-save-status')).toHaveText('Guardado');
    expect(state.active?.notes).toBe('Ingress con TLS');

    state.failPatches = 4;
    await page.getByTestId('session-notes-input').fill('Ingress con TLS y cert-manager');
    await page.getByTestId('session-notes-input').blur();
    await expect(page.getByTestId('session-save-status')).toHaveText('No se pudo guardar', {
      timeout: 20000,
    });
    await expect(page.getByTestId('session-notes-input')).toHaveValue(
      'Ingress con TLS y cert-manager',
    );
    await page.getByTestId('session-retry-save-button').click();
    await expect(page.getByTestId('session-save-status')).toHaveText('Guardado');
  });

  test('W6: closing with a double click saves one session and returns to Inicio with the note', async ({
    page,
  }) => {
    const state = await mockApi(page, { goal: goalFixture() });
    await signIn(page);
    await page.getByTestId('home-today-goal-input').fill('Estudiar Ingress');
    await page.getByTestId('home-start-session-button').click();
    await page.getByTestId('session-finish-button').click();

    await expect(page.getByTestId('screen-p4')).toBeVisible();
    await expect(page.getByTestId('close-complete-button-reason')).toHaveText(
      'Escribe al menos una línea para cerrar la sesión.',
    );
    await page.getByTestId('close-note-input').fill('Mañana sigo con Storage');
    await page.getByTestId('close-goal-met-yes').check();
    await expectNoA11yViolations(page, 'P4');
    await page.getByTestId('close-complete-button').dblclick();

    // U4 (BR15.1): the close now opens P5 Resultado; "Volver al inicio" leads to Inicio.
    await expect(page.getByTestId('screen-p5')).toBeVisible();
    await page.getByTestId('result-home-button').click();
    await expect(page.getByTestId('home-last-note-text')).toHaveText('“Mañana sigo con Storage”');
    expect(closeCalls(state)).toHaveLength(1);
    expect(state.closedSessions).toHaveLength(1);
  });

  test('W1-W6 using only the keyboard', async ({ page }) => {
    const state = await mockApi(page);
    await page.goto('/');
    await expect(page.getByTestId('login-username-input')).toBeFocused();
    await page.keyboard.type(E2E_USERNAME);
    await page.keyboard.press('Tab');
    await page.keyboard.type(E2E_PASSWORD);
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('screen-p1')).toBeVisible();

    await tabTo(page, 'home-create-goal-button');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('goal-name-input')).toBeFocused();
    await page.keyboard.type('Certificación CKA');
    await page.keyboard.press('Tab');
    await page.keyboard.type('Aprobar el examen');
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('goal-deadline-input')).toBeFocused();
    // Same day and month: the field's segment order (D/M or M/D) depends on the machine's locale.
    await page.keyboard.type('03032027');
    await tabTo(page, 'goal-milestone-input');
    await page.keyboard.type('Lab de Services');
    await tabTo(page, 'goal-save-button');
    await page.keyboard.press('Enter');

    await expect(page.getByTestId('home-today-goal-input')).toBeFocused();
    await page.keyboard.type('Estudiar Ingress');
    await tabTo(page, 'home-start-session-button');
    await page.keyboard.press('Enter');

    await expect(page.getByTestId('session-notes-input')).toBeFocused();
    await page.keyboard.type('Notas tomadas con teclado');
    await tabTo(page, 'session-finish-button');
    await page.keyboard.press('Enter');

    await expect(page.getByTestId('close-note-input')).toBeFocused();
    await page.keyboard.type('Mañana sigo');
    await tabTo(page, 'close-goal-met-yes');
    await page.keyboard.press('Space');
    await tabTo(page, 'close-complete-button');
    await page.keyboard.press('Enter');

    // U4: P5 Resultado opens with the focus on "Volver al inicio".
    await expect(page.getByTestId('result-home-button')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('home-last-note-text')).toHaveText('“Mañana sigo”');
    expect(state.goal?.deadline).toBe('2027-03-03');
    expect(state.closedSessions[0]?.notes).toBe('Notas tomadas con teclado');
  });
});
