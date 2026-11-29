import { describe, expect, it } from 'vitest';
import { ApiError, SAVE_FAILED_MESSAGE } from '../../src/api/client';
import { RULE_MESSAGES, errorMessage } from '../../src/lib/errors';

describe('messages of the 409 codes (NFR8.8)', () => {
  it('a known rule code shows the message of the rule, not a generic error', () => {
    const lastMilestone = new ApiError(409, 'LAST_MILESTONE', 'texto del servidor');
    expect(errorMessage(lastMilestone)).toBe('La meta necesita al menos un hito');
    const activeSession = new ApiError(409, 'ACTIVE_SESSION', 'texto del servidor');
    expect(errorMessage(activeSession)).toBe(
      'Termina o descarta la sesión activa antes de cambiar de meta.',
    );
    expect(Object.keys(RULE_MESSAGES)).toEqual(
      expect.arrayContaining([
        'ACTIVE_SESSION',
        'GOAL_NOT_EDITABLE',
        'MILESTONES_PENDING',
        'LIMIT_REACHED',
        'GOAL_CHANGED',
        'LAST_MILESTONE',
        'CONFLICT',
      ]),
    );
  });

  it('an unknown code shows the server message; a screen can override a code', () => {
    expect(errorMessage(new ApiError(409, 'SOMETHING_NEW', 'Mensaje del servidor'))).toBe(
      'Mensaje del servidor',
    );
    const busy = new ApiError(409, 'ACTIVE_SESSION', 'x');
    expect(
      errorMessage(busy, { ACTIVE_SESSION: 'Antes de terminar la meta, cierra la sesión.' }),
    ).toBe('Antes de terminar la meta, cierra la sesión.');
  });

  it('a 400 shows its first field message; anything else falls back to "No se pudo guardar"', () => {
    const invalid = new ApiError(400, 'VALIDATION_FAILED', 'Revisa los datos marcados.', {
      title: 'Escribe el interés antes de agregarlo.',
    });
    expect(errorMessage(invalid)).toBe('Escribe el interés antes de agregarlo.');
    expect(errorMessage(new ApiError(0, 'NETWORK', SAVE_FAILED_MESSAGE))).toBe(SAVE_FAILED_MESSAGE);
    expect(errorMessage(new TypeError('boom'))).toBe(SAVE_FAILED_MESSAGE);
  });
});
