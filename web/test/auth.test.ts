import { beforeEach, describe, expect, it, vi } from 'vitest';

// amazon-cognito-identity-js is replaced by a controllable fake (no network).
const cognito = vi.hoisted(() => {
  const state = {
    authenticate: (callbacks: Record<string, (...args: unknown[]) => void>) =>
      callbacks.onSuccess?.(state.session('access-1', 'refresh-1')),
    refresh: (callback: (error: unknown, session?: unknown) => void) =>
      callback(null, state.session('access-2', 'refresh-1')),
    signOutCalls: 0,
    poolStorage: undefined as unknown,
    expiresAtSec: 0,
    session(access: string, refresh: string) {
      return {
        getAccessToken: () => ({
          getJwtToken: () => access,
          getExpiration: () => state.expiresAtSec,
        }),
        getRefreshToken: () => ({ getToken: () => refresh }),
        getIdToken: () => ({ getJwtToken: () => `id-${access}` }),
      };
    },
  };
  return state;
});

vi.mock('amazon-cognito-identity-js', () => ({
  CognitoUserPool: class {
    constructor(data: { Storage: unknown }) {
      cognito.poolStorage = data.Storage;
    }
  },
  AuthenticationDetails: class {},
  CognitoRefreshToken: class {
    constructor(readonly data: { RefreshToken: string }) {}
  },
  CognitoUser: class {
    authenticateUser(_details: unknown, callbacks: Record<string, (...args: unknown[]) => void>) {
      cognito.authenticate(callbacks);
    }
    refreshSession(_token: unknown, callback: (error: unknown, session?: unknown) => void) {
      cognito.refresh(callback);
    }
    signOut(callback?: () => void) {
      cognito.signOutCalls += 1;
      callback?.();
    }
  },
}));

import { createCognitoAuth, REFRESH_MARGIN_MS } from '../src/auth/cognitoAuth';
import { AuthError, SIGN_IN_MESSAGES } from '../src/auth/AuthAdapter';
import { MemoryStorage, REFRESH_TOKEN_KEY } from '../src/auth/tokenStore';
import { parseConfig } from '../src/auth/config';

const NOW = Date.parse('2026-11-27T15:00:00.000Z');
const config = parseConfig({
  region: 'us-east-1',
  userPoolId: 'us-east-1_AbCdEf123',
  userPoolClientId: 'abcdefghijklmnopqrstuvwxyz',
});

function setup() {
  const timers: { callback: () => void; ms: number }[] = [];
  const auth = createCognitoAuth(config, {
    now: () => NOW,
    setTimer: (callback, ms) => {
      timers.push({ callback, ms });
      return timers.length as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimer: () => undefined,
  });
  return { auth, timers };
}

beforeEach(() => {
  cognito.expiresAtSec = NOW / 1000 + 15 * 60;
  cognito.signOutCalls = 0;
  cognito.authenticate = (callbacks) =>
    callbacks.onSuccess?.(cognito.session('access-1', 'refresh-1'));
  cognito.refresh = (callback) => callback(null, cognito.session('access-2', 'refresh-1'));
});

describe('cognito auth adapter', () => {
  it('stores only the refresh token in localStorage; access and id tokens stay in memory', async () => {
    const { auth } = setup();
    await auth.signIn('testuser', 'una-contraseña-larga');

    expect(Object.keys(window.localStorage)).toEqual([REFRESH_TOKEN_KEY]);
    expect(window.localStorage.getItem(REFRESH_TOKEN_KEY)).toBe('refresh-1');
    expect(JSON.stringify(window.localStorage)).not.toContain('access-1');
    expect(cognito.poolStorage).toBeInstanceOf(MemoryStorage);
    await expect(auth.getAccessToken()).resolves.toBe('access-1');
    expect(() => parseConfig({ region: 'us-east-1' })).toThrow();
  });

  it('schedules a silent renewal one minute before expiry and restores the session after a reload', async () => {
    const { auth, timers } = setup();
    await auth.signIn('testuser', 'una-contraseña-larga');
    expect(timers.at(-1)?.ms).toBe(15 * 60 * 1000 - REFRESH_MARGIN_MS);

    timers.at(-1)?.callback();
    await vi.waitFor(async () => expect(await auth.getAccessToken()).toBe('access-2'));

    const reloaded = setup().auth; // new page: tokens in memory are gone, the refresh token is not
    await expect(reloaded.restoreSession()).resolves.toBe(true);
    await expect(reloaded.getAccessToken()).resolves.toBe('access-2');
  });

  it('a failed renewal clears the tokens and sends the app back to P0', async () => {
    const { auth, timers } = setup();
    const expired = vi.fn();
    auth.onSessionExpired(expired);
    await auth.signIn('testuser', 'una-contraseña-larga');
    cognito.refresh = (callback) => callback(new Error('NotAuthorizedException'));

    timers.at(-1)?.callback();

    await vi.waitFor(() => expect(expired).toHaveBeenCalledTimes(1));
    expect(window.localStorage.getItem(REFRESH_TOKEN_KEY)).toBeNull();
    await expect(auth.getAccessToken()).resolves.toBeNull();
  });

  it('signing out revokes the token and clears everything', async () => {
    const { auth } = setup();
    await auth.signIn('testuser', 'una-contraseña-larga');

    await auth.signOut();

    expect(cognito.signOutCalls).toBe(1);
    expect(window.localStorage.length).toBe(0);
    await expect(auth.getAccessToken()).resolves.toBeNull();
    await expect(auth.restoreSession()).resolves.toBe(false);
  });

  it('a failed sign-in never says which field failed; other failures get a generic message', async () => {
    const { auth } = setup();
    cognito.authenticate = (callbacks) => callbacks.onFailure?.({ code: 'NotAuthorizedException' });
    const rejected = await auth.signIn('testuser', 'mala').catch((e: unknown) => e);
    expect(rejected).toBeInstanceOf(AuthError);
    expect(SIGN_IN_MESSAGES[(rejected as AuthError).kind]).toBe('Usuario o contraseña incorrectos');

    cognito.authenticate = (callbacks) => callbacks.onFailure?.({ name: 'NetworkError' });
    const offline = (await auth.signIn('testuser', 'x').catch((e: unknown) => e)) as AuthError;
    expect(offline.kind).toBe('UNAVAILABLE');

    cognito.authenticate = (callbacks) => callbacks.newPasswordRequired?.({}, {});
    const challenge = (await auth.signIn('testuser', 'x').catch((e: unknown) => e)) as AuthError;
    expect(SIGN_IN_MESSAGES[challenge.kind]).toBe('Usuario o contraseña incorrectos');
    expect(window.localStorage.length).toBe(0);
  });
});
