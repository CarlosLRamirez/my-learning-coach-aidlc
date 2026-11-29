import { describe, expect, it } from 'vitest';
import {
  MAX_MILESTONES,
  activateSchema,
  addInterestSchema,
  addMilestoneSchema,
  addSourceSchema,
  createGoalSchema,
  listGoalsQuerySchema,
  parseBody,
  patchGoalSchema,
  patchMilestoneSchema,
} from '../../../src/domain/schemas';
import { LIMITS } from '../../../src/domain/entities';

const validGoal = () => ({
  name: 'Certificación CKA',
  doneDefinition: 'Aprobar el examen',
  deadline: '2027-03-31',
  milestones: ['Lab de Services'],
});

describe('U2 schemas (NFR1.14)', () => {
  it('createGoal accepts up to 40 milestones and refuses 41', () => {
    const forty = Array.from({ length: MAX_MILESTONES }, (_, i) => `Hito ${i + 1}`);
    expect(MAX_MILESTONES).toBe(40);
    expect(parseBody(createGoalSchema, { ...validGoal(), milestones: forty }).ok).toBe(true);

    const tooMany = parseBody(createGoalSchema, { ...validGoal(), milestones: [...forty, 'x'] });
    expect(!tooMany.ok && tooMany.fields).toEqual({ milestones: 'Puedes agregar hasta 40 hitos.' });
  });

  it('PATCH goal accepts a single field and validates only what arrives (BR5.1)', () => {
    expect(parseBody(patchGoalSchema, { deadline: '2027-06-30' })).toEqual({
      ok: true,
      data: { deadline: '2027-06-30' },
    });
    expect(parseBody(patchGoalSchema, { name: '  CKA  ' })).toEqual({
      ok: true,
      data: { name: 'CKA' },
    });
    const badDate = parseBody(patchGoalSchema, { deadline: '2027-02-30' });
    expect(!badDate.ok && badDate.fields).toEqual({ deadline: 'Elige una fecha límite válida.' });
  });

  it('PATCH goal refuses an empty definition and a body without fields', () => {
    const empty = parseBody(patchGoalSchema, { doneDefinition: '   ' });
    expect(!empty.ok && Object.keys(empty.fields)).toEqual(['doneDefinition']);
    const nothing = parseBody(patchGoalSchema, {});
    expect(!nothing.ok && nothing.fields).toEqual({ body: 'No hay cambios para guardar.' });
  });

  it('milestone: add needs a title; PATCH takes title or completed', () => {
    expect(parseBody(addMilestoneSchema, { title: ' Lab de Ingress ' })).toEqual({
      ok: true,
      data: { title: 'Lab de Ingress' },
    });
    expect(parseBody(addMilestoneSchema, { title: '' }).ok).toBe(false);
    expect(parseBody(patchMilestoneSchema, { completed: true })).toEqual({
      ok: true,
      data: { completed: true },
    });
    const wrongType = parseBody(patchMilestoneSchema, { completed: 'yes' });
    expect(!wrongType.ok && Object.keys(wrongType.fields)).toEqual(['completed']);
    expect(parseBody(patchMilestoneSchema, {}).ok).toBe(false);
  });

  it('source: a name of 1 to 120 characters (BR7.1)', () => {
    expect(parseBody(addSourceSchema, { name: 'Curso de KodeKloud' }).ok).toBe(true);
    const long = parseBody(addSourceSchema, { name: 'x'.repeat(LIMITS.sourceName + 1) });
    expect(!long.ok && long.fields.name).toContain('120');
    expect(parseBody(addSourceSchema, { name: '   ' }).ok).toBe(false);
  });

  it('interest: an empty or blank title explains why (BR6.2)', () => {
    expect(parseBody(addInterestSchema, { title: 'Rust' })).toEqual({
      ok: true,
      data: { title: 'Rust' },
    });
    const blank = parseBody(addInterestSchema, { title: '    ' });
    expect(!blank.ok && blank.fields).toEqual({ title: 'Escribe el interés antes de agregarlo.' });
  });

  it('activate: confirmReplace is an optional boolean', () => {
    expect(parseBody(activateSchema, {})).toEqual({ ok: true, data: {} });
    expect(parseBody(activateSchema, { confirmReplace: true })).toEqual({
      ok: true,
      data: { confirmReplace: true },
    });
    expect(parseBody(activateSchema, { confirmReplace: 'sí' }).ok).toBe(false);
  });

  it('GET /api/goals takes status waiting or finished only', () => {
    expect(parseBody(listGoalsQuerySchema, { status: 'waiting' }).ok).toBe(true);
    expect(parseBody(listGoalsQuerySchema, { status: 'finished' }).ok).toBe(true);
    const active = parseBody(listGoalsQuerySchema, { status: 'active' });
    expect(!active.ok && Object.keys(active.fields)).toEqual(['status']);
  });
});
