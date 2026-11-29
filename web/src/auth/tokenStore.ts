// Token storage (NFR1.4): only the refresh token is persisted, in this origin's localStorage,
// so the session survives reloads. Access and id tokens live only in page memory.
import type { ICognitoStorage } from 'amazon-cognito-identity-js';

export const REFRESH_TOKEN_KEY = 'mlc.refreshToken';

export interface RefreshTokenStore {
  load(): string | null;
  save(token: string): void;
  clear(): void;
}

function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function createRefreshTokenStore(
  storage: Storage | null = browserStorage(),
): RefreshTokenStore {
  return {
    load() {
      try {
        return storage?.getItem(REFRESH_TOKEN_KEY) ?? null;
      } catch {
        return null;
      }
    },
    save(token) {
      try {
        storage?.setItem(REFRESH_TOKEN_KEY, token);
      } catch {
        // Storage blocked (private mode): the session simply does not survive a reload.
      }
    },
    clear() {
      try {
        storage?.removeItem(REFRESH_TOKEN_KEY);
      } catch {
        // Nothing stored when storage is blocked.
      }
    },
  };
}

/**
 * Storage handed to the Cognito library: everything it caches (access, id and refresh tokens,
 * user names) stays in memory and is lost on reload. The refresh token is persisted only by
 * RefreshTokenStore, explicitly.
 */
export class MemoryStorage implements ICognitoStorage {
  private readonly items = new Map<string, string>();

  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }

  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  removeItem(key: string): void {
    this.items.delete(key);
  }

  clear(): void {
    this.items.clear();
  }
}
