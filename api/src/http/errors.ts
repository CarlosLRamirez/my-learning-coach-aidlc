// Common error format of C2/C3: `{ "error": { "code", "message", "fields"? } }`.
// Messages are shown to the user (Spanish). A 500 never carries internal details.

export type ErrorStatus = 400 | 401 | 404 | 409 | 500;

export interface ErrorBody {
  error: { code: string; message: string; fields?: Record<string, string> };
  [extra: string]: unknown;
}

export class AppError extends Error {
  override readonly name = 'AppError';
  constructor(
    readonly status: ErrorStatus,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
    /** Extra top-level members of the body, e.g. the existing session of a 409 (BR3.3). */
    readonly extra?: Record<string, unknown>,
  ) {
    super(message);
  }

  toBody(): ErrorBody {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.fields ? { fields: this.fields } : {}),
      },
      ...(this.extra ?? {}),
    };
  }
}

export const INTERNAL_ERROR_MESSAGE = 'Algo falló en el servidor. Intenta de nuevo.';

export function validationError(fields: Record<string, string>): AppError {
  return new AppError(400, 'VALIDATION_FAILED', 'Revisa los datos marcados.', fields);
}

export function unauthorized(): AppError {
  return new AppError(401, 'UNAUTHORIZED', 'Tu sesión terminó. Entra de nuevo.');
}

export function notFound(code: string, message: string): AppError {
  return new AppError(404, code, message);
}

export function conflict(code: string, message: string, extra?: Record<string, unknown>): AppError {
  return new AppError(409, code, message, undefined, extra);
}

export function internalError(): AppError {
  return new AppError(500, 'INTERNAL', INTERNAL_ERROR_MESSAGE);
}
