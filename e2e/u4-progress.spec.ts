// U4 progress end to end (W18-W22, US3.3, US6.1-US6.3) over the e2e build with the API mocked:
// the plant alive and withered on Inicio, P5 after closing, back to Inicio with the new note,
// the grid, finishing the goal from P5, the milestones of a finished goal, and the keyboard path
// with no axe violations (NFR4.4). The browser clock is fixed with page.clock (Bogotá time zone).
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { E2E_PASSWORD, E2E_USERNAME } from './constants';
import { goalFixture, historyEntry, mockApi, sessionFixture } from './mockApi';

/** Friday 27 November 2026, 10:00 in Bogotá: the local day is 2026-11-27. */
const NOW = new Date('2026-11-27T10:00:00-05:00');

async function expectNoA11yViolations(page: Page, screenName: string) {
  const results = await new AxeBuilder({ page }).analyze();
  const summary = results.violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
  expect(summary, `axe violations on ${screenName}`).toEqual([]);
}

async function signIn(page: Page) {
  await page.clock.setFixedTime(NOW);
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

/** Starts a session from Inicio, finishes it and fills P4; `milestone` is checked if given. */
async function closeASession(page: Page, note: string, goalMet = true, milestone?: string) {
  await page.getByTestId('home-today-goal-input').fill('Lab de Storage');
  await page.getByTestId('home-start-session-button').click();
  await page.getByTestId('session-finish-button').click();
  await expect(page.getByTestId('screen-p4')).toBeVisible();
  await page.getByTestId('close-note-input').fill(note);
  await page.getByTestId(goalMet ? 'close-goal-met-yes' : 'close-goal-met-no').check();
  if (milestone) await page.getByLabel(milestone).check();
  await page.getByTestId('close-complete-button').click();
  await expect(page.getByTestId('screen-p5')).toBeVisible();
}

const gridDay = (page: Page, date: string) =>
  page.locator(`[data-testid="study-grid-day"][data-date="${date}"]`);

test.describe('U4 progress', () => {
  test('W18: Inicio shows the living plant with its level, in text (US3.3)', async ({ page }) => {
    await mockApi(page, { goal: goalFixture(), history: [historyEntry('2026-11-26', true)] });
    await signIn(page);

    await expect(page.getByTestId('home-plant')).toBeVisible();
    await expect(page.getByTestId('plant-caption')).toHaveText('Brote, nivel 2 de 5');
    await expect(page.getByTestId('plant-svg-level-2')).toBeVisible();
    await expectNoA11yViolations(page, 'P1 with a living plant');
  });

  test('W18: after a whole day without sessions the plant is withered, keeping its level (BR13.4)', async ({
    page,
  }) => {
    await mockApi(page, {
      goal: goalFixture(),
      history: [historyEntry('2026-11-23', true), historyEntry('2026-11-24', true)],
    });
    await signIn(page);

    await expect(page.getByTestId('plant-caption')).toHaveText(
      'Se marchitó: una sesión hoy la revive',
    );
    await expect(page.getByTestId('plant-svg-withered')).toBeVisible();
    await expectNoA11yViolations(page, 'P1 with a withered plant');
  });

  test('W19: closing opens P5 with the real time, the plant message and today studied (US6.1)', async ({
    page,
  }) => {
    const state = await mockApi(page, { goal: goalFixture(), active: sessionFixture() });
    await signIn(page);
    await page.getByTestId('resume-banner-close-now-button').click();
    await page.getByTestId('close-note-input').fill('Mañana sigo con Storage');
    await page.getByTestId('close-goal-met-yes').check();
    await page.getByTestId('close-complete-button').click();

    await expect(page.getByTestId('screen-p5')).toBeVisible();
    await expect(page.getByTestId('result-time')).toHaveText('Tiempo: 31 min');
    await expect(page.getByTestId('result-plant-message')).toHaveText('Creció');
    await expect(page.getByTestId('plant-caption')).toHaveText('Brote, nivel 2 de 5');
    await expect(page.getByTestId('goal-progress')).toContainText('0 de 4 hitos, 0 %');
    await expect(gridDay(page, '2026-11-27')).toHaveAttribute('data-studied', 'true');
    expect(state.calls.some((call) => call.path === '/api/progress')).toBe(true);
    await expectNoA11yViolations(page, 'P5');
  });

  test('W19/BR15.2: "Volver al inicio" opens Inicio with the note just saved', async ({ page }) => {
    await mockApi(page, {
      goal: goalFixture(),
      lastNote: { closingNote: 'Nota anterior', closedAt: '2026-11-26T20:00:00.000Z' },
    });
    await signIn(page);
    await expect(page.getByTestId('home-last-note-text')).toHaveText('“Nota anterior”');
    await closeASession(page, 'Mañana sigo con Ingress');

    await page.getByTestId('result-home-button').click();
    await expect(page.getByTestId('screen-p1')).toBeVisible();
    await expect(page.getByTestId('home-last-note-text')).toHaveText('“Mañana sigo con Ingress”');
  });

  test('W21: the grid shows three weeks from Monday, the studied days with ✓ and today as "Hoy" (US6.3)', async ({
    page,
  }) => {
    await mockApi(page, {
      goal: goalFixture(),
      history: [
        historyEntry('2026-11-10', false),
        historyEntry('2026-11-18', true),
        historyEntry('2026-11-26', true),
      ],
    });
    await signIn(page);
    await closeASession(page, 'Hoy no cumplí la meta', false);

    const days = page.getByTestId('study-grid-day');
    await expect(days).toHaveCount(21);
    await expect(days.first()).toHaveAttribute('data-date', '2026-11-09');
    for (const date of ['2026-11-10', '2026-11-18', '2026-11-26', '2026-11-27']) {
      await expect(gridDay(page, date)).toHaveAttribute('data-studied', 'true');
      await expect(gridDay(page, date)).toContainText('✓');
    }
    await expect(gridDay(page, '2026-11-25')).toContainText(
      'Miércoles 25 de noviembre, no estudiado',
    );
    await expect(gridDay(page, '2026-11-27')).toContainText('Hoy');
    await expect(gridDay(page, '2026-11-29')).toHaveAttribute('data-future', 'true');
    await expect(page.getByTestId('result-plant-message')).toHaveText(
      'Hoy no creció; mañana es otra sesión',
    );
  });

  test('W19: with the last milestone closed, "Marcar la meta como terminada" finishes it from P5', async ({
    page,
  }) => {
    const goal = goalFixture();
    goal.milestones = goal.milestones.map((m, index) => ({ ...m, completed: index < 3 }));
    goal.progress = { completed: 3, total: 4, percent: 75 };
    const state = await mockApi(page, { goal });
    await signIn(page);
    await closeASession(page, 'Terminé el simulacro', true, 'Simulacro');

    await expect(page.getByTestId('result-finish-proposal')).toContainText(
      '¿Marcar Certificación CKA como terminada?',
    );
    await page.getByTestId('result-finish-goal-button').click();
    await expect(page.getByTestId('result-goal-finished')).toHaveText(
      'Terminaste Certificación CKA.',
    );
    expect(state.finished[0]?.goalId).toBe('g-1');
    expect(state.goal).toBeNull();
  });

  test('W22: a finished goal opens its milestones, read-only (BR15.3, Q3 B)', async ({ page }) => {
    const finished = {
      ...goalFixture(),
      goalId: 'g-aws',
      name: 'Certificación AWS',
      status: 'finished' as const,
      milestones: [
        { milestoneId: 'g-aws-m1', title: 'Lab de IAM', completed: true },
        { milestoneId: 'g-aws-m2', title: 'Simulacro AWS', completed: true },
      ],
      progress: { completed: 2, total: 2, percent: 100 },
      finishedAt: '2026-11-20T15:00:00.000Z',
    };
    const state = await mockApi(page, { goal: goalFixture(), finished: [finished] });
    await signIn(page);
    await page.getByTestId('app-goals-button').click();
    await page.getByTestId('goals-finished-open-button').click();

    const milestones = page.getByTestId('goals-finished-milestone');
    await expect(milestones).toHaveText([
      '✓ Lab de IAM, completado',
      '✓ Simulacro AWS, completado',
    ]);
    expect(state.calls.some((call) => call.path === '/api/goals/g-aws')).toBe(true);
    await expect(page.getByTestId('goals-finished-item').getByRole('checkbox')).toHaveCount(0);
    await expectNoA11yViolations(page, 'P2 with an open finished goal');
  });

  test('the close, P5 and the way back work with the keyboard only, with no axe violations', async ({
    page,
  }) => {
    const state = await mockApi(page, {
      goal: goalFixture(),
      active: sessionFixture(),
      history: [historyEntry('2026-11-26', true)],
    });
    await signIn(page);
    await expect(page.getByTestId('resume-banner-resume-button')).toBeFocused();
    await tabTo(page, 'resume-banner-close-now-button');
    await page.keyboard.press('Enter');

    await expect(page.getByTestId('close-note-input')).toBeFocused();
    await page.keyboard.type('Cerrada con teclado');
    await tabTo(page, 'close-goal-met-yes');
    await page.keyboard.press('Space');
    await tabTo(page, 'close-complete-button');
    await page.keyboard.press('Enter');

    await expect(page.getByTestId('screen-p5')).toBeVisible();
    await expect(page.getByTestId('result-home-button')).toBeFocused();
    await expect(page.getByTestId('plant-caption')).toHaveText('Planta pequeña, nivel 3 de 5');
    await expectNoA11yViolations(page, 'P5 by keyboard');
    await page.keyboard.press('Enter');

    await expect(page.getByTestId('home-last-note-text')).toHaveText('“Cerrada con teclado”');
    await expect(page.getByTestId('plant-caption')).toHaveText('Planta pequeña, nivel 3 de 5');
    await expectNoA11yViolations(page, 'P1 after P5');
    expect(state.closedSessions).toHaveLength(1);
  });
});
