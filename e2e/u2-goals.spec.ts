// U2 end to end: W7-W12 over the e2e build with the API mocked per C2/C3, the keyboard path
// through P2 and its dialog, and automatic accessibility scans of P2 and ConfirmDialog (NFR4.2).
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import type { Goal } from '../web/src/api/types';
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

async function openGoals(page: Page) {
  await page.getByTestId('app-goals-button').click();
  await expect(page.getByTestId('goals-name-input')).toBeFocused();
}

function goalWith(overrides: Partial<Goal>): Goal {
  return { ...goalFixture(), ...overrides };
}

const doneMilestones = (count: number, completed: number) =>
  Array.from({ length: count }, (_, index) => ({
    milestoneId: `m-${index + 1}`,
    title: `Hito ${index + 1}`,
    completed: index < completed,
  }));

const callsTo = (state: MockState, method: string, pathEnd: string) =>
  state.calls.filter((call) => call.method === method && call.path.endsWith(pathEnd));

test.describe('U2 metas completas', () => {
  test('W7: edit the goal, add a milestone and mark one; Inicio shows the changes', async ({
    page,
  }) => {
    await mockApi(page, { goal: goalFixture() });
    await signIn(page);
    await openGoals(page);

    await page.getByTestId('goals-name-input').fill('CKA 2027');
    await page.getByTestId('goals-save-button').click();
    await expect(page.getByTestId('goals-save-status')).toHaveText('Cambios guardados');
    await page.getByTestId('goals-new-milestone-input').fill('Repaso final');
    await page.getByTestId('goals-add-milestone-button').click();
    await expect(page.getByTestId('goals-milestone-checkbox')).toHaveCount(5);
    await page.getByTestId('goals-milestone-checkbox').first().check();
    await expect(page.getByTestId('goals-progress')).toHaveText('1 de 5 hitos, 20 %');

    await page.getByTestId('goals-back-button').click();
    await expect(page.getByTestId('home-goal-name')).toHaveText('CKA 2027');
    await expect(page.getByTestId('goal-progress')).toContainText('1 de 5 hitos, 20 %');
  });

  test('W8: an overdue deadline is shown with "Editar fecha"; finishing moves the goal to "Metas terminadas"', async ({
    page,
  }) => {
    const state = await mockApi(page, {
      goal: goalWith({
        deadline: '2026-01-15',
        milestones: doneMilestones(2, 2),
        progress: { completed: 2, total: 2, percent: 100 },
      }),
    });
    await signIn(page);
    await expect(page.getByTestId('deadline-notice')).toContainText(
      /Fecha límite vencida hace \d+ días/,
    );
    await expect(page.getByTestId('finish-proposal')).toContainText('Completaste todos los hitos');
    await page.getByTestId('home-finish-goal-button').click();

    await expect(page.getByTestId('home-finished-text')).toHaveText(
      'Terminaste Certificación CKA. Activa otra de tu lista de espera o crea una nueva.',
    );
    expect(callsTo(state, 'POST', '/finish')).toHaveLength(1);
    await page.getByTestId('home-activate-interest-button').click();
    await expect(page.getByTestId('goals-finished-item')).toContainText('Certificación CKA');
  });

  test('W9: the waitlist starts empty, interests are added at the end and removed', async ({
    page,
  }) => {
    await mockApi(page, { goal: goalFixture() });
    await signIn(page);
    await openGoals(page);
    await expect(page.getByTestId('goals-waitlist-empty')).toHaveText(
      'No tienes intereses en espera.',
    );

    await page.getByTestId('goals-add-interest-button').click();
    await expect(page.getByTestId('goals-waitlist-error')).toHaveText(
      'Escribe el interés antes de agregarlo.',
    );
    for (const title of ['Aprender Rust', 'Go concurrente']) {
      await page.getByTestId('goals-new-interest-input').fill(title);
      await page.getByTestId('goals-add-interest-button').click();
      await expect(page.getByTestId('goals-waitlist-item').last()).toContainText(title);
    }
    await page.getByTestId('goals-waitlist-remove-button').first().click();
    await expect(page.getByTestId('goals-waitlist-item')).toHaveCount(1);
    await expect(page.getByTestId('goals-waitlist-item')).toContainText('Go concurrente');
  });

  test('W10: activating an interest asks to move the active goal; the new goal is not ready yet', async ({
    page,
  }) => {
    await mockApi(page, {
      goal: goalWith({
        milestones: doneMilestones(4, 1),
        progress: { completed: 1, total: 4, percent: 25 },
      }),
      interests: [
        {
          kind: 'interest',
          interestId: 'i-1',
          title: 'Aprender Rust',
          createdAt: '2026-11-20T10:00:00.000Z',
        },
      ],
    });
    await signIn(page);
    await openGoals(page);
    await page.getByTestId('goals-waitlist-activate-button').click();

    const dialog = page.getByRole('dialog', { name: '¿Cambiar de meta?' });
    await expect(dialog).toContainText(
      'Solo puedes tener una meta macro activa. ¿Mover Certificación CKA a la lista de espera?',
    );
    await expectNoA11yViolations(page, 'ConfirmDialog');
    await page.getByTestId('goals-switch-dialog-confirm').click();

    await expect(page.getByTestId('goals-name-input')).toHaveValue('Aprender Rust');
    await expect(page.getByTestId('goals-not-ready')).toBeVisible();
    await expect(page.getByTestId('goals-waitlist-item')).toContainText(
      'Certificación CKA1 de 4 hitos',
    );
    await page.getByTestId('goals-back-button').click();
    await page.getByTestId('home-today-goal-input').fill('Empezar Rust');
    await expect(page.getByTestId('home-start-session-button')).toBeDisabled();
    await expect(page.getByTestId('home-start-session-button-reason')).toHaveText(
      'Completa la fecha y al menos un hito para empezar',
    );
  });

  test('W11: a source added in Metas appears in the Inicio picker and travels with the session', async ({
    page,
  }) => {
    const state = await mockApi(page, { goal: goalFixture() });
    await signIn(page);
    await expect(page.getByTestId('home-source-select')).toContainText('Sin fuentes');
    await openGoals(page);
    await page.getByTestId('goals-new-source-input').fill('Curso de KodeKloud');
    await page.getByTestId('goals-add-source-button').click();
    await expect(page.getByTestId('goals-source-name')).toHaveText('Curso de KodeKloud');

    await page.getByTestId('goals-back-button').click();
    await page.getByTestId('home-source-select').selectOption({ label: 'Curso de KodeKloud' });
    await page.getByTestId('home-today-goal-input').fill('Capítulo de Ingress');
    await page.getByTestId('home-start-session-button').click();
    await expect(page.getByTestId('screen-p3')).toBeVisible();
    // U3 (NFR2.15): the tab that starts the session is sent along and owns it.
    expect(callsTo(state, 'POST', '/api/sessions')[0]?.body).toEqual({
      todayGoal: 'Capítulo de Ingress',
      sourceId: state.goal?.sources[0]?.sourceId,
      tabId: expect.any(String),
    });
  });

  test('W12: a milestone marked when closing raises the progress on Inicio from 1 of 4 to 2 of 4', async ({
    page,
  }) => {
    const state = await mockApi(page, {
      goal: goalWith({
        milestones: doneMilestones(4, 1),
        progress: { completed: 1, total: 4, percent: 25 },
      }),
    });
    await signIn(page);
    await page.getByTestId('home-today-goal-input').fill('Hito 2');
    await page.getByTestId('home-start-session-button').click();
    await page.getByTestId('session-finish-button').click();

    await expect(page.getByTestId('close-milestone-checkbox')).toHaveCount(3);
    await page.getByTestId('close-note-input').fill('Terminé el hito 2');
    await page.getByTestId('close-goal-met-yes').check();
    await page.getByLabel('Hito 2').check();
    await page.getByTestId('close-complete-button').click();

    await expect(page.getByTestId('goal-progress')).toContainText('2 de 4 hitos, 50 %');
    expect(callsTo(state, 'POST', '/close')[0]?.body).toMatchObject({
      completedMilestoneIds: ['m-2'],
    });
  });

  test('P2 and the dialog work with the keyboard only (NFR4.2)', async ({ page }) => {
    await mockApi(page, {
      goal: goalFixture(),
      interests: [
        {
          kind: 'interest',
          interestId: 'i-1',
          title: 'Aprender Rust',
          createdAt: '2026-11-20T10:00:00.000Z',
        },
      ],
    });
    await signIn(page);
    await page.getByTestId('app-goals-button').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('goals-name-input')).toBeFocused();

    const activate = page.getByTestId('goals-waitlist-activate-button');
    for (let i = 0; i < 40; i += 1) {
      if (await activate.evaluate((element) => element === document.activeElement)) break;
      await page.keyboard.press('Tab');
    }
    await expect(activate).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('goals-switch-dialog-cancel')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('goals-switch-dialog-confirm')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('goals-switch-dialog-cancel')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(activate).toBeFocused();

    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('goals-name-input')).toHaveValue('Aprender Rust');
  });

  test('P2 with every section filled has no accessibility violations (NFR4.2)', async ({
    page,
  }) => {
    await mockApi(page, {
      goal: goalWith({
        milestones: doneMilestones(3, 1),
        progress: { completed: 1, total: 3, percent: 33 },
        sources: [{ sourceId: 's-1', name: 'Curso de KodeKloud' }],
      }),
      interests: [
        {
          kind: 'interest',
          interestId: 'i-1',
          title: 'Aprender Rust',
          createdAt: '2026-11-20T10:00:00.000Z',
        },
      ],
      waiting: [
        {
          ...goalWith({ goalId: 'g-2', name: 'Curso de Go', status: 'waiting' }),
          waitingSince: '2026-11-10T10:00:00.000Z',
        },
      ],
      finished: [
        {
          ...goalWith({ goalId: 'g-0', name: 'Certificación AWS', status: 'finished' }),
          finishedAt: '2026-10-01T10:00:00.000Z',
        },
      ],
    });
    await signIn(page);
    await openGoals(page);
    await expect(page.getByTestId('goals-finished-item')).toContainText('Certificación AWS');
    await expect(page.getByTestId('goals-waitlist-item')).toHaveCount(2);
    await expectNoA11yViolations(page, 'P2 Metas');

    await page.getByTestId('goals-milestone-remove-button').first().click();
    await page.getByTestId('goals-milestone-remove-button').first().click();
    await page.getByTestId('goals-milestone-remove-button').first().click();
    await expect(page.getByTestId('goals-active-error')).toHaveText(
      'La meta necesita al menos un hito',
    );
    await expectNoA11yViolations(page, 'P2 Metas with an error');
  });
});
