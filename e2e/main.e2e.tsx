// SECURITY NOTICE: end-to-end entry ONLY. It mounts the app with a fake AuthAdapter that skips
// the real sign-in. It is built only by e2e/vite.config.ts and never by the production build
// (web/src/main.tsx). CI fails if the marker below is ever found in web/dist.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from '../web/src/App';
import { AuthError, type AuthAdapter } from '../web/src/auth/AuthAdapter';
import { E2E_ACCESS_TOKEN, E2E_MARKER, E2E_PASSWORD, E2E_USERNAME } from './constants';

function createFakeAuth(): AuthAdapter {
  let signedIn = false;
  const listeners = new Set<() => void>();
  return {
    async signIn(username, password) {
      await new Promise((resolve) => setTimeout(resolve, 150));
      if (username !== E2E_USERNAME || password !== E2E_PASSWORD) {
        throw new AuthError('INVALID_CREDENTIALS');
      }
      signedIn = true;
    },
    async restoreSession() {
      return signedIn;
    },
    async getAccessToken() {
      return signedIn ? E2E_ACCESS_TOKEN : null;
    },
    async signOut() {
      signedIn = false;
    },
    onSessionExpired(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element');
container.dataset.authMode = E2E_MARKER;
createRoot(container).render(
  <StrictMode>
    <App auth={createFakeAuth()} />
  </StrictMode>,
);
