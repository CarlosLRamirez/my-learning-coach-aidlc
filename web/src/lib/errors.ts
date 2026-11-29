// NFR8.8: every error of a U2 operation is shown where it happened, in text. A 409 for a
// business rule shows the message of that rule; an unknown code shows the server's message.
import { ApiError, SAVE_FAILED_MESSAGE } from '../api/client';

export const RULE_MESSAGES: Readonly<Record<string, string>> = {
  ACTIVE_GOAL_EXISTS: 'Ya tienes una meta activa',
  ACTIVE_SESSION: 'Termina o descarta la sesión activa antes de cambiar de meta.',
  GOAL_NOT_EDITABLE: 'Solo puedes cambiar la meta activa.',
  MILESTONES_PENDING: 'Aún quedan hitos pendientes. Complétalos para terminar la meta.',
  LIMIT_REACHED: 'Llegaste al máximo de elementos de esta lista.',
  GOAL_CHANGED: 'Tu meta activa cambió. Recarga e intenta de nuevo.',
  LAST_MILESTONE: 'La meta necesita al menos un hito',
  CONFLICT: 'Los datos cambiaron. Recarga e intenta de nuevo.',
};

/**
 * The text to show for a failed operation. `overrides` gives a code a message specific to the
 * screen (finishing with an active session, for example).
 */
export function errorMessage(
  error: unknown,
  overrides: Readonly<Record<string, string>> = {},
): string {
  if (!(error instanceof ApiError)) return SAVE_FAILED_MESSAGE;
  if (error.status === 409) {
    return overrides[error.code] ?? RULE_MESSAGES[error.code] ?? error.message;
  }
  if (error.status === 400 && error.fields) {
    const [first] = Object.values(error.fields);
    if (first) return first;
  }
  return error.message;
}
