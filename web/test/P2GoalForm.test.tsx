import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import P2GoalForm, { GOAL_FORM_TEXT } from '../src/screens/P2GoalForm';
import { ApiError } from '../src/api/client';
import { fakeApi } from './helpers';

function renderForm(api = fakeApi()) {
  const onSaved = vi.fn();
  const onBack = vi.fn();
  render(<P2GoalForm api={api} onSaved={onSaved} onBack={onBack} />);
  return { api, onSaved, onBack };
}

async function fillValid() {
  await userEvent.type(screen.getByTestId('goal-name-input'), ' Certificación CKA ');
  await userEvent.type(screen.getByTestId('goal-done-input'), 'Aprobar el examen');
  fireEvent.change(screen.getByTestId('goal-deadline-input'), { target: { value: '2027-03-31' } });
  await userEvent.type(screen.getAllByTestId('goal-milestone-input')[0]!, 'Lab de Services');
}

describe('P2 Metas (create)', () => {
  it('saves a complete goal and goes back to Inicio', async () => {
    const { api, onSaved } = renderForm();
    await fillValid();
    await userEvent.click(screen.getByTestId('goal-save-button'));

    expect(api.createGoal).toHaveBeenCalledWith({
      name: 'Certificación CKA',
      doneDefinition: 'Aprobar el examen',
      deadline: '2027-03-31',
      milestones: ['Lab de Services'],
    });
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('marks every missing field next to it and keeps what was typed (BR2.1)', async () => {
    const { api } = renderForm();
    await userEvent.type(screen.getByTestId('goal-name-input'), 'Solo el nombre');
    await userEvent.click(screen.getByTestId('goal-save-button'));

    expect(screen.queryByTestId('goal-name-error')).not.toBeInTheDocument();
    expect(screen.getByTestId('goal-doneDefinition-error')).toHaveTextContent(
      GOAL_FORM_TEXT.doneDefinition,
    );
    expect(screen.getByTestId('goal-deadline-error')).toHaveTextContent(GOAL_FORM_TEXT.deadline);
    expect(screen.getByTestId('goal-milestones-error')).toHaveTextContent(
      GOAL_FORM_TEXT.milestones,
    );
    expect(screen.getByTestId('goal-name-input')).toHaveValue('Solo el nombre');
    expect(screen.getByTestId('goal-done-input')).toHaveAttribute('aria-invalid', 'true');
    expect(api.createGoal).not.toHaveBeenCalled();
  });

  it('shows "Ya tienes una meta activa" on 409', async () => {
    const { onSaved } = renderForm(
      fakeApi({
        createGoal: vi.fn(async () =>
          Promise.reject(new ApiError(409, 'ACTIVE_GOAL_EXISTS', 'Ya tienes una meta activa')),
        ),
      }),
    );
    await fillValid();
    await userEvent.click(screen.getByTestId('goal-save-button'));

    expect(await screen.findByTestId('goal-form-error')).toHaveTextContent(
      GOAL_FORM_TEXT.activeGoalExists,
    );
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByTestId('goal-name-input')).toHaveValue(' Certificación CKA ');
  });

  it('"+ Agregar hito" adds a milestone field and blank ones are ignored', async () => {
    const { api } = renderForm();
    await fillValid();
    await userEvent.click(screen.getByTestId('goal-add-milestone-button'));
    await userEvent.click(screen.getByTestId('goal-add-milestone-button'));
    const inputs = screen.getAllByTestId('goal-milestone-input');
    expect(inputs).toHaveLength(3);
    await userEvent.type(inputs[1]!, 'Lab de Ingress');
    await userEvent.click(screen.getByTestId('goal-save-button'));

    expect(api.createGoal).toHaveBeenCalledWith(
      expect.objectContaining({ milestones: ['Lab de Services', 'Lab de Ingress'] }),
    );
  });
});
