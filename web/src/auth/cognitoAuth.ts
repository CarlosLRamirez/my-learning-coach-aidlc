// AuthAdapter over Amazon Cognito with amazon-cognito-identity-js: own login form, SRP
// (the password never travels in clear and never reaches our API), no hosted UI (NFR1.1).
// Silent renewal one minute before the access token expires; sign-out revokes the token.
import {
  AuthenticationDetails,
  CognitoRefreshToken,
  CognitoUser,
  CognitoUserPool,
  type CognitoUserSession,
} from 'amazon-cognito-identity-js';
import { AuthError, type AuthAdapter } from './AuthAdapter';
import type { AuthConfig } from './config';
import { createRefreshTokenStore, MemoryStorage, type RefreshTokenStore } from './tokenStore';

export const REFRESH_MARGIN_MS = 60_000;
/** Username used to rebuild the user object from a refresh token (it is not sent to Cognito). */
const RESTORED_USER = 'mlc-restored-session';
const REJECTED_CREDENTIALS = new Set([
  'NotAuthorizedException',
  'UserNotFoundException',
  'UserNotConfirmedException',
  'PasswordResetRequiredException',
]);

export interface CognitoAuthOptions {
  tokenStore?: RefreshTokenStore;
  now?: () => number;
  setTimer?: (callback: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (timer: ReturnType<typeof setTimeout>) => void;
}

interface MemoryTokens {
  accessToken: string;
  /** Epoch milliseconds. */
  expiresAt: number;
}

export function createCognitoAuth(
  config: AuthConfig,
  options: CognitoAuthOptions = {},
): AuthAdapter {
  const tokenStore = options.tokenStore ?? createRefreshTokenStore();
  const now = options.now ?? (() => Date.now());
  const setTimer = options.setTimer ?? ((callback, ms) => setTimeout(callback, ms));
  const clearTimer = options.clearTimer ?? ((timer) => clearTimeout(timer));
  const storage = new MemoryStorage();
  const pool = new CognitoUserPool({
    UserPoolId: config.userPoolId,
    ClientId: config.userPoolClientId,
    Storage: storage,
  });
  const listeners = new Set<() => void>();
  let user: CognitoUser | null = null;
  let tokens: MemoryTokens | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let refreshing: Promise<boolean> | null = null;

  function forget() {
    if (timer) clearTimer(timer);
    timer = null;
    tokens = null;
    user = null;
    storage.clear();
    tokenStore.clear();
  }

  function expire() {
    forget();
    listeners.forEach((listener) => listener());
  }

  function adopt(session: CognitoUserSession) {
    const access = session.getAccessToken();
    tokens = { accessToken: access.getJwtToken(), expiresAt: access.getExpiration() * 1000 };
    tokenStore.save(session.getRefreshToken().getToken());
    if (timer) clearTimer(timer);
    const delay = Math.max(0, tokens.expiresAt - REFRESH_MARGIN_MS - now());
    timer = setTimer(() => {
      void refresh().then((ok) => {
        if (!ok) expire();
      });
    }, delay);
  }

  function refresh(): Promise<boolean> {
    if (refreshing) return refreshing;
    const stored = tokenStore.load();
    if (!stored) return Promise.resolve(false);
    const current =
      user ?? new CognitoUser({ Username: RESTORED_USER, Pool: pool, Storage: storage });
    refreshing = new Promise<boolean>((resolve) => {
      current.refreshSession(
        new CognitoRefreshToken({ RefreshToken: stored }),
        (error, session) => {
          if (error || !session) {
            resolve(false);
            return;
          }
          user = current;
          adopt(session as CognitoUserSession);
          resolve(true);
        },
      );
    }).finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  return {
    signIn(username, password) {
      const candidate = new CognitoUser({ Username: username, Pool: pool, Storage: storage });
      const details = new AuthenticationDetails({ Username: username, Password: password });
      return new Promise<void>((resolve, reject) => {
        candidate.authenticateUser(details, {
          onSuccess: (session) => {
            user = candidate;
            adopt(session);
            resolve();
          },
          onFailure: (error: { name?: string; code?: string }) => {
            const code = error?.code ?? error?.name ?? '';
            const kind = REJECTED_CREDENTIALS.has(code) ? 'INVALID_CREDENTIALS' : 'UNAVAILABLE';
            reject(new AuthError(kind, { cause: error }));
          },
          // The single user is created with a permanent password (infra/bootstrap/README.md);
          // any other challenge is not supported by this app.
          newPasswordRequired: () => reject(new AuthError('UNSUPPORTED_CHALLENGE')),
          mfaRequired: () => reject(new AuthError('UNSUPPORTED_CHALLENGE')),
          totpRequired: () => reject(new AuthError('UNSUPPORTED_CHALLENGE')),
          customChallenge: () => reject(new AuthError('UNSUPPORTED_CHALLENGE')),
        });
      });
    },

    async restoreSession() {
      if (tokens && tokens.expiresAt - REFRESH_MARGIN_MS > now()) return true;
      const ok = await refresh();
      if (!ok) forget();
      return ok;
    },

    async getAccessToken() {
      if (tokens && tokens.expiresAt - REFRESH_MARGIN_MS > now()) return tokens.accessToken;
      if (!tokenStore.load()) return null;
      const ok = await refresh();
      if (!ok) {
        expire();
        return null;
      }
      return tokens ? (tokens as MemoryTokens).accessToken : null;
    },

    async signOut() {
      const current = user;
      if (current) {
        await new Promise<void>((resolve) => {
          // Revokes the refresh token in Cognito; local data is cleared even if that fails.
          current.signOut(() => resolve());
        });
      }
      forget();
    },

    onSessionExpired(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
