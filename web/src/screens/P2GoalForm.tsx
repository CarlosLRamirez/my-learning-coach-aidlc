// P2 Metas, create form (U1: W2, BR2.1, BR2.4): name, definition of done, deadline and
// milestones with "+ Agregar hito". Each missing field is marked next to it and nothing typed is
// lost. U2 (W10, BR6.4): with an active goal, saving first asks to move it to the waitlist and
// then creates with `confirmReplace`. P2Goals renders this form and puts its other sections below.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ApiError, type ApiClient } from '../api/client';
import type { CreateGoalInput } from '../api/types';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PrimaryButton } from '../components/PrimaryButton';
import { errorMessage } from '../lib/errors';

export const GOAL_FORM_TEXT = {
  name: 'Escribe el nombre de la meta.',
  doneDefinition: 'Escribe qué significa terminar esta meta.',
  deadline: 'Elige una fecha límite válida.',
  milestones: 'Agrega al menos un hito.',
  activeGoalExists: 'Ya tienes una meta activa',
} as const;

type Field = 'name' | 'doneDefinition' | 'deadline' | 'milestones';
type FieldErrors = Partial<Record<Field, string>>;

export interface P2GoalFormProps {
  api: ApiClient;
  onSaved: () => void;
  onBack: () => void;
  /** Name of the active goal that the new one replaces (asks for confirmation first). */
  currentGoalName?: string | undefined;
  backLabel?: string;
  /** Other sections of P2 shown under the form (waitlist, finished goals). */
  children?: ReactNode;
}

/** BR6.4: the text of the confirmation, with the goal name as plain text (NFR1.16). */
export function switchGoalMessage(currentName: string): string {
  return `Solo puedes tener una meta macro activa. ¿Mover ${currentName} a la lista de espera?`;
}

function validate(input: CreateGoalInput): FieldErrors {
  const errors: FieldErrors = {};
  if (!input.name.trim()) errors.name = GOAL_FORM_TEXT.name;
  if (!input.doneDefinition.trim()) errors.doneDefinition = GOAL_FORM_TEXT.doneDefinition;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.deadline)) errors.deadline = GOAL_FORM_TEXT.deadline;
  if (input.milestones.length === 0) errors.milestones = GOAL_FORM_TEXT.milestones;
  return errors;
}

function errorProps(field: Field, errors: FieldErrors) {
  return errors[field]
    ? { 'aria-invalid': true as const, 'aria-describedby': `goal-${field}-error` }
    : {};
}

function FieldError({ field, errors }: { field: Field; errors: FieldErrors }) {
  if (!errors[field]) return null;
  return (
    <p id={`goal-${field}-error`} className="field-error" data-testid={`goal-${field}-error`}>
      {errors[field]}
    </p>
  );
}

export default function P2GoalForm({
  api,
  onSaved,
  onBack,
  currentGoalName,
  backLabel = '< Volver al inicio',
  children,
}: P2GoalFormProps) {
  const [pendingInput, setPendingInput] = useState<CreateGoalInput | null>(null);
  const [name, setName] = useState('');
  const [doneDefinition, setDoneDefinition] = useState('');
  const [deadline, setDeadline] = useState('');
  const [milestones, setMilestones] = useState<string[]>(['']);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  function updateMilestone(index: number, value: string) {
    setMilestones((current) => current.map((title, i) => (i === index ? value : title)));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const input: CreateGoalInput = {
      name: name.trim(),
      doneDefinition: doneDefinition.trim(),
      deadline,
      milestones: milestones.map((title) => title.trim()).filter(Boolean),
    };
    const found = validate(input);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) return;
    if (currentGoalName) {
      setPendingInput(input);
      return;
    }
    await save(input);
  }

  async function save(input: CreateGoalInput) {
    setSaving(true);
    try {
      await api.createGoal(input);
      onSaved();
    } catch (failure) {
      setPendingInput(null);
      if (failure instanceof ApiError && failure.status === 400 && failure.fields) {
        setErrors(failure.fields as FieldErrors);
      } else if (failure instanceof ApiError && failure.code === 'ACTIVE_GOAL_EXISTS') {
        setFormError(GOAL_FORM_TEXT.activeGoalExists);
      } else {
        setFormError(failure instanceof ApiError ? errorMessage(failure) : 'No se pudo guardar');
      }
      setSaving(false);
    }
  }

  return (
    <main className="screen" data-testid="screen-p2">
      <div className="row">
        <button
          type="button"
          className="button-link"
          onClick={onBack}
          data-testid="goal-back-button"
        >
          {backLabel}
        </button>
      </div>
      <h1>Crear meta macro</h1>
      <form className="card screen" onSubmit={handleSubmit} noValidate data-testid="goal-form">
        <div className="field">
          <label htmlFor="goal-name">Nombre</label>
          <input
            id="goal-name"
            ref={nameRef}
            type="text"
            maxLength={120}
            value={name}
            onChange={(event) => setName(event.target.value)}
            data-testid="goal-name-input"
            {...errorProps('name', errors)}
          />
          <FieldError field="name" errors={errors} />
        </div>
        <div className="field">
          <label htmlFor="goal-done">Definición de terminado</label>
          <input
            id="goal-done"
            type="text"
            maxLength={500}
            value={doneDefinition}
            onChange={(event) => setDoneDefinition(event.target.value)}
            data-testid="goal-done-input"
            {...errorProps('doneDefinition', errors)}
          />
          <FieldError field="doneDefinition" errors={errors} />
        </div>
        <div className="field">
          <label htmlFor="goal-deadline">Fecha límite</label>
          <input
            id="goal-deadline"
            type="date"
            value={deadline}
            onChange={(event) => setDeadline(event.target.value)}
            data-testid="goal-deadline-input"
            {...errorProps('deadline', errors)}
          />
          <FieldError field="deadline" errors={errors} />
        </div>
        <fieldset
          data-testid="goal-milestones"
          {...(errors.milestones ? { 'aria-describedby': 'goal-milestones-error' } : {})}
        >
          <legend>Hitos</legend>
          {milestones.map((title, index) => (
            <div className="milestone-row field" key={index}>
              <label className="visually-hidden" htmlFor={`goal-milestone-${index}`}>
                Hito {index + 1}
              </label>
              <input
                id={`goal-milestone-${index}`}
                type="text"
                maxLength={120}
                value={title}
                onChange={(event) => updateMilestone(index, event.target.value)}
                data-testid="goal-milestone-input"
              />
            </div>
          ))}
          <button
            type="button"
            className="button-secondary"
            onClick={() => setMilestones((current) => [...current, ''])}
            data-testid="goal-add-milestone-button"
          >
            + Agregar hito
          </button>
          <FieldError field="milestones" errors={errors} />
        </fieldset>
        <PrimaryButton type="submit" label="Guardar" loading={saving} testId="goal-save-button" />
        <div role="alert">
          {formError && (
            <p className="error-text" data-testid="goal-form-error">
              {formError}
            </p>
          )}
        </div>
      </form>
      {children}
      {pendingInput && currentGoalName && (
        <ConfirmDialog
          title="¿Cambiar de meta?"
          message={switchGoalMessage(currentGoalName)}
          testId="goal-replace-dialog"
          busy={saving}
          onCancel={() => setPendingInput(null)}
          onConfirm={() => void save({ ...pendingInput, confirmReplace: true })}
        />
      )}
    </main>
  );
}
