import { describe, expect, it } from 'vitest';
import {
  closeSessionSchema,
  createGoalSchema,
  parseBody,
  startSessionSchema,
} from '../../../src/domain/schemas';
import { LIMITS } from '../../../src/domain/entities';

function validGoalBody() {
  return {
    name: 'Certificación CKA',
    doneDefinition: 'Aprobar el examen',
    deadline: '2027-03-31',
    milestones: ['Lab de Services', 'Lab de Ingress'],
  };
}

describe('createGoalSchema and startSessionSchema', () => {
  it('accepts a valid goal body and trims text', () => {
    const result = parseBody(createGoalSchema, { ...validGoalBody(), name: '  CKA  ' });
    expect(result).toEqual({
      ok: true,
      data: {
        name: 'CKA',
        doneDefinition: 'Aprobar el examen',
        deadline: '2027-03-31',
        milestones: ['Lab de Services', 'Lab de Ingress'],
      },
    });
  });

  it('accepts a valid session body with no source', () => {
    const result = parseBody(startSessionSchema, { todayGoal: 'Terminar el lab', sourceId: null });
    expect(result).toEqual({ ok: true, data: { todayGoal: 'Terminar el lab', sourceId: null } });
  });

  it('marks a missing name in fields', () => {
    const { name: _omitted, ...body } = validGoalBody();
    const result = parseBody(createGoalSchema, body);
    expect(result).toEqual({ ok: false, fields: { name: 'Escribe el nombre de la meta.' } });
  });

  it('marks a missing deadline in fields', () => {
    const result = parseBody(createGoalSchema, { ...validGoalBody(), deadline: undefined });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.fields).toEqual({ deadline: 'Elige una fecha límite válida.' });
  });

  it('marks missing milestones, including a list with only blank titles, and every missing field at once', () => {
    const blank = parseBody(createGoalSchema, { ...validGoalBody(), milestones: ['  ', ''] });
    expect(!blank.ok && blank.fields).toEqual({ milestones: 'Agrega al menos un hito.' });

    const everything = parseBody(createGoalSchema, { name: ' ', milestones: [] });
    expect(!everything.ok && Object.keys(everything.fields).sort()).toEqual([
      'deadline',
      'doneDefinition',
      'milestones',
      'name',
    ]);
  });

  it('rejects text over the maximum length', () => {
    const longName = parseBody(createGoalSchema, {
      ...validGoalBody(),
      name: 'x'.repeat(LIMITS.goalName + 1),
    });
    expect(!longName.ok && longName.fields.name).toContain(String(LIMITS.goalName));

    const longToday = parseBody(startSessionSchema, {
      todayGoal: 'x'.repeat(LIMITS.todayGoal + 1),
    });
    expect(!longToday.ok && Object.keys(longToday.fields)).toEqual(['todayGoal']);

    const longNote = parseBody(closeSessionSchema, {
      closingNote: 'a'.repeat(LIMITS.closingNote + 1),
      goalMet: true,
      closedLocalDay: '2026-11-27',
    });
    expect(!longNote.ok && Object.keys(longNote.fields)).toEqual(['closingNote']);
  });

  it('rejects an impossible or badly formatted date', () => {
    for (const deadline of ['2026-02-30', '2026-13-01', '27/11/2026', '2026-1-5']) {
      const result = parseBody(createGoalSchema, { ...validGoalBody(), deadline });
      expect(result.ok, deadline).toBe(false);
    }
    expect(parseBody(createGoalSchema, { ...validGoalBody(), deadline: '2028-02-29' }).ok).toBe(
      true,
    );
  });

  it('rejects a todayGoal that only has spaces, and a body that is not an object', () => {
    const spaces = parseBody(startSessionSchema, { todayGoal: '    ' });
    expect(spaces).toEqual({
      ok: false,
      fields: { todayGoal: 'Escribe la meta de hoy para empezar.' },
    });
    expect(parseBody(startSessionSchema, null)).toEqual({
      ok: false,
      fields: { body: 'El cuerpo de la petición debe ser un objeto JSON.' },
    });
  });
});
