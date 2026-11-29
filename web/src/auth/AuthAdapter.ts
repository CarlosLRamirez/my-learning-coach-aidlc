// The app talks to the sign-in service only through this interface (NFR1.1, NFR1.4).
// Production uses cognitoAuth.ts; end-to-end tests mount a fake from e2e/main.e2e.tsx only.

export type AuthErrorKind = 'INVALID_CREDENTIALS' | 'UNAVAILABLE' | 'UNSUPPORTED_CHALLENGE';

export class AuthError extends Error {
  override readonly name = 'AuthError';
  constructor(
    readonly kind: AuthErrorKind,
    options?: { cause?: unknown },
  ) {
    super(`Sign-in failed: ${kind}`, options);
  }
}

export interface AuthAdapter {
  /** Authenticates with username and password; throws AuthError. */
  signIn(username: string, password: string): Promise<void>;
  /** Opens the session again from the stored refresh token; false when there is none. */
  restoreSession(): Promise<boolean>;
  /** A valid access token, refreshed when it is about to expire; null when signed out. */
  getAccessToken(): Promise<string | null>;
  /** Revokes the refresh token and forgets every token. */
  signOut(): Promise<void>;
  /** Called when the session can no longer be renewed (the UI returns to P0). */
  onSessionExpired(listener: () => void): () => void;
}

/** User-facing messages of P0 (BR1.3: a failed sign-in never says which field failed). */
export const SIGN_IN_MESSAGES: Record<AuthErrorKind, string> = {
  INVALID_CREDENTIALS: 'Usuario o contraseña incorrectos',
  UNAVAILABLE: 'No pude conectar con el servicio de entrada. Intenta de nuevo.',
  UNSUPPORTED_CHALLENGE: 'Usuario o contraseña incorrectos',
};
